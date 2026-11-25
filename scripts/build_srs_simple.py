from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from pathlib import Path

TEMPLATE = Path('/Users/daniel/Downloads/SRSTemplate (1).docx')
OUTPUT = Path('/Users/daniel/Desktop/Fall 2026/Senior Project/WeHaul/WeHaul_Requirements_Specification.docx')

doc = Document(TEMPLATE)
section = doc.sections[0]
section.top_margin = Inches(1)
section.bottom_margin = Inches(1)
section.left_margin = Inches(1)
section.right_margin = Inches(1)

body = doc._element.body
for child in list(body):
    if child.tag != qn('w:sectPr'):
        body.remove(child)

styles = doc.styles
styles['Normal'].font.name = 'Helvetica'
styles['Normal'].font.size = Pt(12)

def paragraph(text='', bold=False, size=12, align=None, before=0, after=6):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(after)
    r = p.add_run(text)
    r.bold = bold
    r.font.name = 'Helvetica'
    r.font.size = Pt(size)
    r.font.color.rgb = RGBColor(0, 0, 0)
    return p

def heading(text, size=14, before=12):
    return paragraph(text, bold=True, size=size, before=before, after=5)

def item(number, title, text, success):
    paragraph(f'{number}. {title}', bold=True, size=12, before=6, after=2)
    paragraph(text, size=12, after=2)
    paragraph('Success measure: ' + success, size=12, after=7)

def bullet(text):
    paragraph('• ' + text, size=12, after=3)

paragraph('WeHaul Requirements Specification', bold=True, size=18, align=WD_ALIGN_PARAGRAPH.CENTER, after=18)
paragraph('Team Member: Daniel Acosta')
paragraph('Description of project: WeHaul is a web application that connects customers who need to move large items with local drivers who have suitable vehicles. Customers can request a haul, provide pickup and drop-off information, select a vehicle type, and follow the request. Drivers can view available requests, accept a request, and update its status.', after=12)

heading('Section 1: Introduction')
paragraph('Introduction: People can find affordable furniture and appliances but may not have a truck, van, or help to move them. WeHaul addresses this problem by connecting customers with local drivers who have the right vehicle for the job.')
paragraph('Purpose: WeHaul will provide a simple way for customers to request transportation and for drivers to find and accept hauling jobs. The system will store users, vehicles, trips, statuses, payments, and ratings so the main process can be demonstrated from start to finish.')
paragraph('Scope: The MVP will include customer and driver accounts, trip requests, address information, vehicle selection, estimated pricing, driver acceptance, and trip status updates. Google sign-in, Stripe payments, real-time tracking, and notifications are stretch features. The project will not include a large commercial dispatch system, a full insurance process, or a production-level background check system.')
paragraph('Technologies Used: React and Vite, Node.js and Express, Supabase PostgreSQL, bcrypt, JWT, Leaflet, OpenStreetMap, Git, and GitHub. Stripe and Google OAuth are planned stretch integrations.')

heading('Section 2a: Must Have Requirements')
item('1', 'User registration and login', 'The system shall allow a customer or driver to create an account and log in with an email and password.', 'A user can create an account, log out, and log back in. The password is stored as a bcrypt hash and a valid JWT is returned after login.')
item('2', 'Customer trip request', 'The system shall allow an authenticated customer to create a trip request with a pickup address, drop-off address, and vehicle type.', 'The customer submits the form and a new trip with requested status is saved in Supabase and displayed in the customer view.')
item('3', 'Route and price estimate', 'The system shall display the selected addresses on a map and calculate an estimated distance, duration, and price.', 'The customer enters two valid addresses and sees the map points, distance, duration, and price before submitting the request.')
item('4', 'Driver vehicle information', 'The system shall allow an authenticated driver to view the active vehicles assigned to that driver.', 'The driver logs in and sees only the active vehicles assigned to that driver.')
item('5', 'Driver request acceptance', 'The system shall allow an authenticated driver to view open trip requests and accept one using an active vehicle.', 'The driver selects an open request and vehicle, accepts it, and the trip changes from requested to accepted.')
item('6', 'Trip status updates', 'The system shall allow an authorized driver to move an accepted trip through the defined delivery statuses.', 'The driver demonstrates accepted, en_route, picked_up, delivered, and cancelled cases. Invalid changes are rejected.')

heading('Section 2b: Stretch Requirements')
item('1', 'Google authentication', 'The system may allow users to register and log in with a Google account.', 'Google OAuth is enabled and a user can successfully sign in.')
item('2', 'Stripe payments', 'The system may allow a customer to pay for an accepted trip through Stripe.', 'A Stripe test payment changes the trip payment status to paid.')
item('3', 'Real-time tracking', 'The system may display the driver location and trip progress in near real time.', 'Test driver location updates appear on the customer map.')
item('4', 'Ratings and notifications', 'The system may allow customers to rate completed trips and receive status notifications.', 'A completed trip receives a rating and the customer sees a status notification.')

heading('Section 2c: Weekly Schedule')
for text in [
    'Week 1: Project proposal and MVP planning — 7 hours.',
    'Week 2: Architecture and early research — 5 hours.',
    'Week 3: Interactive wireframes — 11 hours.',
    'Week 4: Database design, ERD, schema, and seed data — 9 hours.',
    'Week 5: React frontend, Express backend, Supabase connection, and API routes — 14 hours.',
    'Week 6: Registration, login, bcrypt, JWT, and protected routes — 8 hours.',
    'Week 7: Requirements specification — 10 hours.',
    'Week 8: Customer trip request workflow — 10 hours.',
    'Week 9: Maps, distance, and price calculation — 10 hours.',
    'Week 10: Driver workflow and request acceptance — 9 hours.',
    'Week 11: Trip status workflow — 10 hours.',
    'Week 12: Stretch integration research — 9 hours.',
    'Week 13: Testing and bug fixes — 8 hours.',
    'Week 14: Final documentation and presentation — 6 hours.',
]:
    bullet(text)
paragraph('Total planned project time: 126 hours. Current status: On-schedule.', after=12)

heading('Section 3: Design Overview of the Product')
heading('Workflow', size=12, before=8)
paragraph('Customer workflow: The customer creates an account or logs in. The customer enters pickup and drop-off addresses, selects a vehicle type, views the map and estimated price, and submits a trip request. After a driver accepts it, the customer can view the trip status. When the trip is delivered, the customer may rate the driver.')
paragraph('Driver workflow: The driver creates an account or logs in. The driver views active vehicles and available trip requests. The driver selects a vehicle and accepts a request. The driver then updates the trip through accepted, en_route, picked_up, and delivered statuses.')
heading('Resources', size=12, before=8)
for text in ['React and Vite for the user interface.', 'Express for the REST API and authorization.', 'Supabase for PostgreSQL storage.', 'bcrypt and JWT for authentication.', 'Leaflet and OpenStreetMap for the map interface.', 'Git and GitHub for source control and documentation.']:
    bullet(text)
heading('Data at Rest', size=12, before=8)
paragraph('User profiles, vehicles, trips, trip status history, and ratings are stored in Supabase PostgreSQL. Passwords are stored as bcrypt hashes and never as plain text. JWT tokens are kept by the client for the active session.')
heading('Data on the Wire', size=12, before=8)
paragraph('The React client sends JSON requests to the Express API. The API validates the user and role before reading or changing data in Supabase. Sensitive server keys remain in the backend environment.')
heading('Data State', size=12, before=8)
paragraph('The trip state flow is: requested → accepted → en_route → picked_up → delivered. A requested trip may be cancelled, and an accepted trip may be cancelled when allowed. Each status change is recorded in trip_status_history.')
heading('HMI HCI GUI', size=12, before=8)
paragraph('The interface is mobile-first. The customer view contains authentication, address fields, vehicle selection, a route map, price estimate, and recent requests. The driver view contains active vehicles and available requests. The design uses large buttons, simple forms, clear status labels, and responsive cards.')
heading('Pictures and Diagrams', size=12, before=8)
paragraph('The project includes interactive wireframes in wehaul-wireframes.html and database documentation in docs/database-design.md. The ERD represents users, vehicles, trips, trip status history, and ratings.')

doc.add_page_break()
heading('Section 4: Verification')
heading('Demo', size=12, before=8)
paragraph('The demonstration will use one customer account, one driver account, and one active vehicle. The customer will register, log in, enter two addresses, view the route estimate, and submit a trip. The driver will log in, view the open request, select a vehicle, and accept it. The driver will update the trip status while the customer view confirms the changes. Supabase records will verify that users, trips, coordinates, prices, and status history were saved.')
heading('Testing', size=12, before=8)
for text in [
    'M1: Register with valid data, log out, and log in again. Test a wrong password and duplicate email.',
    'M2: Submit a trip request and verify the trip row and requested status in Supabase.',
    'M3: Use two addresses and verify map points, distance, duration, and price estimate.',
    'M4: Log in as different drivers and verify that vehicle access is limited to the correct driver.',
    'M5: Accept an open trip with an active vehicle and verify the driver, vehicle, and accepted status.',
    'M6: Test valid status transitions and attempt an invalid transition. The invalid change must be rejected.',
    'S1-S4: If completed, test Google OAuth, Stripe test payments, tracking updates, ratings, and notifications.',
]:
    bullet(text)

heading('Sources Citation and Resources Links')
for link in [
    'React: https://react.dev/learn',
    'Vite: https://vite.dev/guide/',
    'Node.js: https://nodejs.org/learn',
    'Express: https://expressjs.com/',
    'Supabase Database: https://supabase.com/docs/guides/database/overview',
    'PostgreSQL: https://www.postgresql.org/docs/',
    'bcryptjs: https://www.npmjs.com/package/bcryptjs',
    'JSON Web Tokens: https://jwt.io/introduction',
    'jsonwebtoken: https://www.npmjs.com/package/jsonwebtoken',
    'Leaflet: https://leafletjs.com/reference.html',
    'OpenStreetMap: https://www.openstreetmap.org/about',
    'Nominatim Search API: https://nominatim.org/release-docs/latest/api/Search/',
    'Stripe: https://docs.stripe.com/',
    'Google authentication with Supabase: https://supabase.com/docs/guides/auth/social-sign-in/auth-google',
]:
    bullet(link)

doc.core_properties.title = 'WeHaul Requirements Specification'
doc.core_properties.author = 'Daniel Acosta'
doc.core_properties.subject = 'CSE 499 Senior Project Requirements'
doc.save(OUTPUT)
print(OUTPUT)
