from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from pathlib import Path

TEMPLATE = Path('/Users/daniel/Downloads/SRSTemplate (1).docx')
OUTPUT = Path('/Users/daniel/Desktop/Fall 2026/Senior Project/WeHaul/WeHaul_Requirements_Specification.docx')

def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:fill'), fill)
    tc_pr.append(shd)

def set_cell_text(cell, text, bold=False, color='000000', size=9):
    cell.text = ''
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(2)
    run = p.add_run(str(text))
    run.bold = bold
    run.font.name = 'Helvetica'
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER

def set_borders(table, color='D9D9D9'):
    borders = table._tbl.tblPr.first_child_found_in('w:tblBorders')
    if borders is None:
        borders = OxmlElement('w:tblBorders')
        table._tbl.tblPr.append(borders)
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        element = borders.find(qn('w:' + edge))
        if element is None:
            element = OxmlElement('w:' + edge)
            borders.append(element)
        element.set(qn('w:val'), 'single')
        element.set(qn('w:sz'), '4')
        element.set(qn('w:space'), '0')
        element.set(qn('w:color'), color)

def add_table(doc, headers, rows):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_borders(table)
    for i, header in enumerate(headers):
        set_cell_text(table.rows[0].cells[i], header, bold=True, color='FFFFFF', size=8.5)
        shade(table.rows[0].cells[i], '404040')
    for row_index, row in enumerate(rows):
        cells = table.add_row().cells
        for i, value in enumerate(row):
            set_cell_text(cells[i], value, size=8)
            if row_index % 2 == 1:
                shade(cells[i], 'F2F2F2')
    doc.add_paragraph().paragraph_format.space_after = Pt(2)

def add_heading(doc, text, level=1):
    p = doc.add_paragraph(style=f'Heading {level}')
    p.paragraph_format.space_before = Pt(12 if level == 1 else 8)
    p.paragraph_format.space_after = Pt(5)
    run = p.add_run(text)
    run.font.name = 'Helvetica'
    run.font.color.rgb = RGBColor(0, 0, 0)

def add_para(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 1.08
    run = p.add_run(text)
    run.font.name = 'Helvetica'
    run.font.size = Pt(10.5)

def add_bullets(doc, items):
    for item in items:
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(3)
        run = p.add_run('• ' + item)
        run.font.name = 'Helvetica'
        run.font.size = Pt(10.5)

doc = Document(TEMPLATE)
section = doc.sections[0]
section.top_margin = Inches(0.75)
section.bottom_margin = Inches(0.75)
section.left_margin = Inches(0.8)
section.right_margin = Inches(0.8)
body = doc._element.body
for child in list(body):
    if child.tag != qn('w:sectPr'):
        body.remove(child)

styles = doc.styles
styles['Normal'].font.name = 'Helvetica'
styles['Normal'].font.size = Pt(10.5)
for name in ('Heading 1', 'Heading 2', 'Heading 3'):
    if name not in [style.name for style in styles]:
        styles.add_style(name, 1)
    styles[name].font.name = 'Helvetica'
    styles[name].font.color.rgb = RGBColor(0, 0, 0)
styles['Heading 1'].font.size = Pt(14)
styles['Heading 1'].font.bold = True
styles['Heading 2'].font.size = Pt(12)
styles['Heading 2'].font.bold = True

title = doc.add_paragraph()
title.alignment = WD_ALIGN_PARAGRAPH.CENTER
title.paragraph_format.space_after = Pt(14)
run = title.add_run('WeHaul Requirements Specification')
run.bold = True
run.font.name = 'Helvetica'
run.font.size = Pt(20)

add_para(doc, 'Team Member: Daniel Acosta')
add_para(doc, 'Project Description: WeHaul is a web application that connects customers who need to move large items with local drivers who have suitable vehicles. Customers can request a haul, provide pickup and drop-off information, select a vehicle type, and follow the request. Drivers can view available requests, accept a request, and update its status.')

add_heading(doc, 'Section 1 Introduction')
add_para(doc, 'Introduction: People can find affordable furniture and appliances but may not have a truck, van, or help to move them. WeHaul addresses this problem by connecting customers with local drivers who have the right vehicle for the job.')
add_para(doc, 'Purpose: WeHaul will provide a simple way for customers to request transportation and for drivers to find and accept hauling jobs. The system will store users, vehicles, trips, statuses, payments, and ratings so the main process can be demonstrated from start to finish.')
add_para(doc, 'Scope: The MVP will include customer and driver accounts, trip requests, address information, vehicle selection, estimated pricing, driver acceptance, and trip status updates. Google sign-in, Stripe payments, real-time tracking, and notifications are stretch features. The project will not include a large commercial dispatch system, a full insurance process, or a production-level background check system.')
add_para(doc, 'Technologies Used: React and Vite for the frontend; Node.js and Express for the backend; Supabase PostgreSQL for the database; bcrypt and JWT for authentication; Leaflet and OpenStreetMap for the initial map interface; Git and GitHub for version control. Stripe and Google OAuth are planned stretch integrations.')

add_heading(doc, 'Section 2a Must Have Requirements')
must = [
('M1 User registration and login', 'The system shall allow a customer or driver to create an account and log in with an email and password.', 'Create a new account, log out, and log back in. The password is stored as a bcrypt hash and a valid JWT is returned after login.'),
('M2 Customer trip request', 'The system shall allow an authenticated customer to create a trip request with pickup address, drop-off address, and vehicle type.', 'Submit the form and verify that a new trip with requested status is saved in Supabase and displayed in the customer view.'),
('M3 Route and price estimate', 'The system shall display the selected addresses on a map and calculate an estimated distance, duration, and price for a trip request.', 'Enter two valid addresses and verify that map points, distance, duration, and price appear before submission.'),
('M4 Driver vehicle information', 'The system shall allow an authenticated driver to view the active vehicles assigned to that driver.', 'Log in as a driver and verify that only that driver’s active vehicles are available.'),
('M5 Driver request acceptance', 'The system shall allow an authenticated driver to view open trip requests and accept one using an active vehicle.', 'Select an open request and vehicle, accept it, and verify that the trip changes from requested to accepted.'),
('M6 Trip status updates', 'The system shall allow an authorized driver to move an accepted trip through the defined delivery statuses.', 'Demonstrate accepted, en_route, picked_up, delivered, and cancelled cases while invalid changes are rejected.'),
]
add_table(doc, ['ID and Requirement', 'Functional Requirement', 'Success Measure and Demonstration'], must)

add_heading(doc, 'Section 2b Stretch Requirements')
stretch = [
('S1 Google authentication', 'The system may allow users to register and log in with a Google account.', 'Enable Google OAuth and demonstrate a successful Google sign-in.'),
('S2 Stripe payments', 'The system may allow a customer to pay for an accepted trip through Stripe.', 'Use Stripe test mode and verify that the trip payment status changes to paid.'),
('S3 Real-time tracking', 'The system may display driver location and trip progress in near real time.', 'Send test driver location updates and verify that the customer map changes.'),
('S4 Ratings and notifications', 'The system may allow customers to rate completed trips and receive status notifications.', 'Complete a trip, submit a rating, and verify that the rating and notification are saved or displayed.'),
]
add_table(doc, ['ID and Stretch Requirement', 'Description', 'Success Measure and Demonstration'], stretch)

add_heading(doc, 'Section 2c Weekly Schedule')
schedule = [
('1', 'Project proposal and MVP planning', '7', 'Project idea, scope, risks, and technology plan'),
('2', 'Architecture and early research', '5', 'Project structure and technology research'),
('3', 'Interactive wireframes', '11', 'Customer and driver wireframes'),
('4', 'Database design', '9', 'ERD, schema, seed data, and database tests'),
('5', 'Frontend and backend foundation', '14', 'React, Express, Supabase connection, and API routes'),
('6', 'Authentication', '8', 'Registration, login, bcrypt, JWT, and protected routes'),
('7', 'Requirements specification', '10', 'Approved requirements document with acceptance criteria'),
('8', 'Customer trip request workflow', '10', 'Customer can submit and view a trip request'),
('9', 'Map and distance workflow', '10', 'Addresses, route estimate, distance, and price calculation'),
('10', 'Driver workflow', '9', 'Driver can view and accept an available request'),
('11', 'Trip status workflow', '10', 'Driver can update trip progress and customer can view it'),
('12', 'Stretch integration research', '9', 'Stripe, Google OAuth, or notifications prototype'),
('13', 'Testing and bug fixes', '8', 'Requirement tests and end-to-end workflow tests'),
('14', 'Final documentation and presentation', '6', 'Final demo, documentation, and project submission'),
]
add_table(doc, ['Week', 'Planned Work', 'Hours', 'Completion Criteria'], schedule)
add_para(doc, 'Total planned project time: 126 hours. Current status: On-schedule.')

add_heading(doc, 'Section 3 Design Overview of the Product')
add_heading(doc, 'Workflow', 2)
add_para(doc, 'Customer workflow: The customer creates an account or logs in. The customer enters pickup and drop-off addresses, selects a vehicle type, views the map and estimated price, and submits a trip request. The request is saved with requested status. After a driver accepts it, the customer can view the assigned driver and trip status. When the trip is delivered, the customer may rate the driver.')
add_para(doc, 'Driver workflow: The driver creates an account or logs in. The driver views active vehicles and available trip requests. The driver selects a vehicle and accepts a request. The driver then updates the trip through accepted, en_route, picked_up, and delivered statuses.')

add_heading(doc, 'Resources', 2)
add_bullets(doc, ['React and Vite provide the mobile-friendly user interface.', 'Express provides the REST API and validates requests and authorization.', 'Supabase provides PostgreSQL storage and database access.', 'bcrypt and JWT provide password protection and API session authorization.', 'Leaflet and OpenStreetMap provide the initial map display and address workflow.', 'Git and GitHub provide source control and project documentation.'])

add_heading(doc, 'Data at Rest', 2)
add_para(doc, 'User profiles, vehicles, trips, trip status history, and ratings are stored in Supabase PostgreSQL. Passwords are never stored as plain text; the backend stores bcrypt password hashes. JWT tokens are kept by the client for the active session and are not stored as database records.')

add_heading(doc, 'Data on the Wire', 2)
add_para(doc, 'The React client sends JSON requests over HTTPS in production to the Express API. The API validates the authenticated user and role before reading or changing data in Supabase. Sensitive server keys remain in the backend environment.')

add_heading(doc, 'Data State', 2)
add_para(doc, 'The trip state flow is: requested → accepted → en_route → picked_up → delivered. A requested trip may be cancelled, and an accepted trip may be cancelled when allowed. Each status change is recorded in trip_status_history with the trip ID, status, user, notes, and timestamp. The database rejects invalid transitions.')

add_heading(doc, 'HMI HCI GUI', 2)
add_para(doc, 'The interface is designed mobile-first. The customer view contains authentication, address fields, vehicle selection, a route map, price estimate, and recent requests. The driver view contains active vehicles and available requests. Large buttons, simple forms, clear status labels, and responsive cards support use on a phone.')

add_heading(doc, 'Pictures and Diagrams', 2)
add_para(doc, 'The project includes interactive wireframes in wehaul-wireframes.html and database design documentation in docs/database-design.md. The ERD represents users, vehicles, trips, trip status history, and ratings. The final document may include screenshots of the customer request screen, driver request screen, ERD, and trip status flow.')

doc.add_page_break()
add_heading(doc, 'Section 4 Verification')
add_heading(doc, 'Demo', 2)
add_para(doc, 'The demonstration will use one customer account, one driver account, and at least one active vehicle. First, the customer will register, log in, enter two addresses, view the route estimate, and submit a trip. Next, the driver will log in, view the open request, select a vehicle, and accept it. The driver will update the trip status while the customer view confirms the changes. Database records will be shown in Supabase to verify that users, trips, coordinates, prices, and status history were saved.')

add_heading(doc, 'Testing', 2)
testing = [
('M1', 'Register with valid data, log out, and log in again. Test a wrong password and duplicate email.'),
('M2', 'Submit a request with valid addresses and vehicle type. Verify the trip row and requested status in Supabase.'),
('M3', 'Use two valid addresses and verify two map points, distance, duration, and price estimate.'),
('M4', 'Log in as different drivers and verify that vehicle access is limited to the correct driver.'),
('M5', 'Accept an open trip with an active vehicle and verify the driver, vehicle, and accepted status.'),
('M6', 'Test valid status transitions and attempt an invalid transition. The invalid change must be rejected.'),
('S1-S4', 'If completed, test OAuth, Stripe test payments, tracking updates, ratings, and notifications using test data.'),
]
add_table(doc, ['Requirement', 'Verification Procedure and Acceptance Criteria'], testing)

add_heading(doc, 'Sources Citation and Resources Links')
for link in [
    'Supabase documentation: https://supabase.com/docs',
    'React documentation: https://react.dev',
    'Express documentation: https://expressjs.com',
    'Leaflet documentation: https://leafletjs.com',
    'OpenStreetMap: https://www.openstreetmap.org',
    'Stripe documentation: https://docs.stripe.com',
    'JSON Web Token introduction: https://jwt.io/introduction',
    'bcryptjs package: https://www.npmjs.com/package/bcryptjs',
]:
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run('• ' + link)
    r.font.name = 'Helvetica'
    r.font.size = Pt(9.5)

doc.core_properties.title = 'WeHaul Requirements Specification'
doc.core_properties.author = 'Daniel Acosta'
doc.core_properties.subject = 'CSE 499 Senior Project Requirements'
doc.save(OUTPUT)
print(OUTPUT)
