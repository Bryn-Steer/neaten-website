<?php

declare(strict_types=1);

namespace Neaten\Waitlist;

use PDO;

/**
 * Gleam Team waiting list: validation, storage and rate limiting.
 *
 * Registrations live in one SQLite table with a unique, case-insensitive
 * email column, so the same person can only join once. Rate-limit attempts
 * are stored as hashed keys and timestamps only, and expire after a day.
 */
final class Waitlist
{
    private const FULL_POSTCODE = '/^([A-Z]{1,2}[0-9][A-Z0-9]?)([0-9][A-Z]{2})$/';
    private const OUTWARD_CODE = '/^[A-Z]{1,2}[0-9][A-Z0-9]?$/';
    private const NAME = '/^[\p{L}\p{M}][\p{L}\p{M}\' .\-’]{0,49}$/u';

    private ?PDO $db = null;

    /** @param array<string,mixed> $config */
    public function __construct(private readonly array $config)
    {
    }

    /**
     * Checks and normalises a submission.
     *
     * @param array<string,mixed> $input
     * @return array{0: array<string,mixed>, 1: array<string,string>} [clean values, field errors]
     */
    public function validate(array $input): array
    {
        $get = static fn (string $key): string => is_string($input[$key] ?? null) ? trim((string) $input[$key]) : '';
        $errors = [];

        $firstName = preg_replace('/\s+/u', ' ', $get('first_name')) ?? '';
        if ($firstName === '') {
            $errors['first_name'] = 'Please enter your first name.';
        } elseif (!preg_match(self::NAME, $firstName)) {
            $errors['first_name'] = 'Please enter your first name using letters only.';
        }

        $email = mb_strtolower($get('email'));
        if ($email === '') {
            $errors['email'] = 'Please enter your email address.';
        } elseif (strlen($email) > 254
            || filter_var($email, FILTER_VALIDATE_EMAIL) === false
            || !str_contains(substr($email, strrpos($email, '@') + 1), '.')) {
            $errors['email'] = 'Please enter a valid email address, e.g. name@example.com.';
        }

        $postcode = strtoupper((string) preg_replace('/\s+/', '', $get('postcode')));
        $district = '';
        if ($postcode === '') {
            $errors['postcode'] = 'Please enter your postcode.';
        } elseif (preg_match(self::FULL_POSTCODE, $postcode, $m)) {
            $district = $m[1];
            $postcode = $m[1] . ' ' . $m[2];
        } elseif (preg_match(self::OUTWARD_CODE, $postcode)) {
            $district = $postcode;
        } else {
            $errors['postcode'] = 'Please enter a UK postcode, e.g. M20 2AB, or the first part, e.g. M20.';
        }

        $service = $get('service');
        if ($service === '') {
            $errors['service'] = 'Please choose a service.';
        } elseif (!in_array($service, $this->config['services'], true)) {
            $errors['service'] = 'Please choose a service from the list.';
        }

        $marketing = in_array($get('marketing'), ['yes', 'on', '1'], true);

        $source = $get('source');
        if (!preg_match('#^/[A-Za-z0-9/._-]{0,160}$#', $source)) {
            $source = '';
        }

        return [[
            'first_name' => $firstName,
            'email' => $email,
            'postcode' => $postcode,
            'postcode_district' => $district,
            'service' => $service,
            'marketing' => $marketing,
            'source' => $source,
        ], $errors];
    }

    /**
     * Stores a validated registration.
     *
     * @param array<string,mixed> $clean output of validate()
     * @return 'joined'|'already'
     */
    public function register(array $clean): string
    {
        $statement = $this->db()->prepare(
            'INSERT INTO registrations
                (created_at, first_name, email, postcode, postcode_district, service,
                 waitlist_consent_text, marketing_consent, marketing_consent_text, consent_version, source_page)
             VALUES
                (:created_at, :first_name, :email, :postcode, :district, :service,
                 :waitlist_text, :marketing, :marketing_text, :version, :source)
             ON CONFLICT(email) DO NOTHING'
        );
        $statement->execute([
            ':created_at' => gmdate('Y-m-d\TH:i:s\Z'),
            ':first_name' => $clean['first_name'],
            ':email' => $clean['email'],
            ':postcode' => $clean['postcode'],
            ':district' => $clean['postcode_district'],
            ':service' => $clean['service'],
            ':waitlist_text' => $this->config['waitlist_consent_text'],
            ':marketing' => $clean['marketing'] ? 1 : 0,
            ':marketing_text' => $clean['marketing'] ? $this->config['marketing_consent_text'] : null,
            ':version' => $this->config['consent_version'],
            ':source' => $clean['source'] !== '' ? $clean['source'] : null,
        ]);

        return $statement->rowCount() === 1 ? 'joined' : 'already';
    }

    /**
     * Records an attempt for $key unless a window is full.
     *
     * @param list<array{0:int,1:int}> $windows [limit, seconds] pairs
     * @return int 0 when allowed, otherwise seconds until the next attempt is allowed
     */
    public function hit(string $key, array $windows): int
    {
        $db = $this->db();
        $now = time();
        $hash = hash_hmac('sha256', $key, (string) $this->config['hash_salt']);

        $db->beginTransaction();
        try {
            $db->prepare('DELETE FROM attempts WHERE at <= ?')->execute([$now - 86400]);
            foreach ($windows as [$limit, $seconds]) {
                $q = $db->prepare('SELECT at FROM attempts WHERE key = ? AND at > ? ORDER BY at DESC LIMIT 1 OFFSET ?');
                $q->execute([$hash, $now - $seconds, $limit - 1]);
                $oldest = $q->fetchColumn();
                if ($oldest !== false) {
                    $db->commit();
                    return max(1, (int) $oldest + $seconds - $now);
                }
            }
            $db->prepare('INSERT INTO attempts (key, at) VALUES (?, ?)')->execute([$hash, $now]);
            $db->commit();
            return 0;
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }

    public function db(): PDO
    {
        if ($this->db !== null) {
            return $this->db;
        }

        $path = (string) $this->config['database'];
        $dir = dirname($path);
        if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
            throw new \RuntimeException('Cannot create waiting list storage: ' . $dir);
        }

        $db = new PDO('sqlite:' . $path, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $db->exec('PRAGMA busy_timeout = 5000');
        $db->exec('PRAGMA journal_mode = WAL');
        $db->exec('PRAGMA foreign_keys = ON');
        $db->exec(
            'CREATE TABLE IF NOT EXISTS registrations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                first_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                postcode TEXT NOT NULL,
                postcode_district TEXT NOT NULL,
                service TEXT NOT NULL,
                waitlist_consent_text TEXT NOT NULL,
                marketing_consent INTEGER NOT NULL DEFAULT 0,
                marketing_consent_text TEXT,
                consent_version TEXT NOT NULL,
                source_page TEXT
            )'
        );
        $db->exec('CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL)');
        $db->exec('CREATE INDEX IF NOT EXISTS attempts_key_at ON attempts (key, at)');
        @chmod($path, 0600);

        return $this->db = $db;
    }
}
