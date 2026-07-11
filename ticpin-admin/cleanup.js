const fs = require('fs');
const file = 'components/newadminpanel/panels/BookingsMaster.tsx';
let lines = fs.readFileSync(file, 'utf8').split('\n');

// 1. Replace the mock data block with the new import
const startMock = lines.findIndex(l => l.includes('type BookingTicket = {'));
const endMock = lines.findIndex(l => l.includes('function BookingsInnerPanel() {'));

if (startMock !== -1 && endMock !== -1) {
  lines.splice(startMock - 1, endMock - startMock, 
    "import { BookingTicket, Booking, mockOrganizers, mockItems, initialMockBookings } from './bookingsMockData';\n"
  );
  console.log("Extracted mock data & added import.");
}

// 2. Remove the orphaned MOCK DATA components at the bottom
const startOrphan = lines.findIndex(l => l.includes('{/* MOCK DATA REMOVED'));
if (startOrphan !== -1) {
  const deleted = lines.splice(startOrphan, lines.length - startOrphan);
  console.log("Deleted " + deleted.length + " lines of orphaned mock components.");
}

fs.writeFileSync(file, lines.join('\n'));
