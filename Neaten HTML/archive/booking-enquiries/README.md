# Archived: booking enquiry and contact forms

While Gleam Team is preparing to launch, the website collects waiting list
registrations instead of booking enquiries (see `waiting-list.html`,
`waitlist.php` and `waitlist/`). These files are the previous journey, kept
intact so it can be restored when bookings open:

- `appointment.html` + `booking.php`: the booking enquiry form and its email handler
- `contact.html` + `contact.php`: the contact message form and its email handler

To restore: move the files back to the site root, set the real email addresses
in both PHP files, remove the redirects for `appointment.html` and `contact.html`
in the root `.htaccess`, add both pages back to `ROOT_PAGES` in `tools/build.mjs`,
and point the "Join the waiting list" calls to action back at them.

This folder is blocked from the web by `archive/.htaccess`.
