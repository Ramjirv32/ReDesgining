const fs = require('fs');
const file = 'components/newadminpanel/panels/BookingsMaster.tsx';
let content = fs.readFileSync(file, 'utf8');

// Insert the import
content = content.replace(
  "import { useSearchParams, useRouter, usePathname } from 'next/navigation';",
  "import { useSearchParams, useRouter, usePathname } from 'next/navigation';\nimport EventAnalyticsPanel from './admin-analytics/index';"
);

// Replace the block
const startMarker = "{/* Performance Analytics & Audit */}";
const endMarker = "              {/* Attendees Demographic Table */}";

const startIndex = content.indexOf(startMarker);
// We want to delete until the end of the activeSubTab === 'analytics' block, which is right before the closing </div> of activeItem
// Let's use a regex or string splitting

// Actually, I know the exact lines from the view_file. It starts around 2378 and ends at 2610.
// Let's just split by lines and replace.
const lines = content.split('\n');

const firstLineIndex = lines.findIndex(line => line.includes("{/* Performance Analytics & Audit */}"));
const closingIndex = lines.findIndex((line, i) => i > firstLineIndex && line.trim() === ")}"); // This is at 2609

if (firstLineIndex !== -1 && closingIndex !== -1) {
  const newBlock = `              {/* Performance Analytics & Audit */}
              {activeSubTab === 'analytics' && activeItem && (
                <div className="mt-6 border border-[#d5dee5] rounded-sm bg-white overflow-hidden shadow-sm h-[800px]">
                  <EventAnalyticsPanel />
                </div>
              )}`;
  
  lines.splice(firstLineIndex, (closingIndex - firstLineIndex + 1), newBlock);
  fs.writeFileSync(file, lines.join('\n'), 'utf8');
  console.log("Successfully replaced analytics block.");
} else {
  console.log("Could not find the bounds for replacement.", firstLineIndex, closingIndex);
}
