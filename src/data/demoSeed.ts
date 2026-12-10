import beforeUrl from '../assets/demo/counter-before.jpg';
import afterUrl from '../assets/demo/counter-after.jpg';
import deliveryUrl from '../assets/demo/duct-delivery.jpg';
import samplePlan from '../assets/sample-floor-plan.svg';
import { dateToday } from '../lib/workflows';
import type { DemoSeed } from '../storage/DemoLocalAdapter';
import type { Asset, AssetDetails, BoqLine, Project, RecceCheck, Snag } from '../types';

const company = 'Meridian Retail Projects';
const stamp = (offset: number) => new Date(dateToday(offset) + 'T10:30:00+05:30').toISOString();
const version = 'demo-v1';

const projects: Project[] = [
  { id: 'BLR-014', revision: version, siteCode: 'BLR-014', name: 'Indiranagar Flagship', brand: 'Form & Found', city: 'Bengaluru', manager: 'Aarav Mehta', company, currency: 'INR', carpetAreaSqft: 3200, handoverTargetDate: dateToday(9), phase: 'Execution', status: 'Open', health: 'On Track', readinessPercent: 82 },
  { id: 'MUM-028', revision: version, siteCode: 'MUM-028', name: 'Phoenix Palladium', brand: 'Northline Studio', city: 'Mumbai', manager: 'Ishita Rao', company, currency: 'INR', carpetAreaSqft: 2800, handoverTargetDate: dateToday(16), phase: 'Execution', status: 'Open', health: 'Margin Bleed Risk', readinessPercent: 57 },
  { id: 'DEL-009', revision: version, siteCode: 'DEL-009', name: 'Saket Select City', brand: 'Form & Found', city: 'Delhi', manager: 'Rohan Desai', company, currency: 'INR', carpetAreaSqft: 2400, handoverTargetDate: dateToday(-2), phase: 'Design', status: 'Open', health: 'Schedule Delay', readinessPercent: 47 },
];

const vendors = [
  { id: 'axis', name: 'Axis Buildcraft', group: 'Civil contractor', active: true },
  { id: 'grain', name: 'Grain & Frame', group: 'Joinery contractor', active: true },
  { id: 'volt', name: 'Voltline Systems', group: 'Electrical and MEP', active: true },
  { id: 'air', name: 'AirGrid Services', group: 'HVAC installation', active: true },
  { id: 'lumen', name: 'Lumen Works', group: 'Lighting and signage', active: true },
];

const templates = [
  { itemCode: 'CIV-001', trade: 'Civil', description: 'Vitrified floor tiles with screed', uom: 'sqft', boqQuantity: 2400, boqRate: 265, vendorId: 'axis' },
  { itemCode: 'CAR-002', trade: 'Carpentry', description: 'Oak display joinery and cash wrap', uom: 'rft', boqQuantity: 155, boqRate: 4600, vendorId: 'grain' },
  { itemCode: 'MEP-003', trade: 'MEP/Electrical', description: 'Distribution board and power outlets', uom: 'Nos', boqQuantity: 100, boqRate: 7200, vendorId: 'volt' },
  { itemCode: 'HVA-004', trade: 'HVAC', description: 'GI ducting, diffusers and balancing', uom: 'sqft', boqQuantity: 1100, boqRate: 680, vendorId: 'air' },
  { itemCode: 'LGT-005', trade: 'Lighting', description: 'LED track lights and drivers', uom: 'Nos', boqQuantity: 125, boqRate: 4750, vendorId: 'lumen' },
  { itemCode: 'SGN-006', trade: 'Signage', description: 'Backlit storefront lettering', uom: 'set', boqQuantity: 1, boqRate: 310000, vendorId: 'lumen' },
] satisfies Pick<BoqLine, 'itemCode' | 'trade' | 'description' | 'uom' | 'boqQuantity' | 'boqRate' | 'vendorId'>[];

const boqs = projects.map((project, index) => ({
  id: project.id, projectId: project.id, revision: version,
  lines: templates.map((line, itemIndex) => ({
    ...line, id: project.id + '-' + line.itemCode, erpItemId: line.itemCode,
    executedQuantity: [0.77, 0.71, 0.38][index]! * line.boqQuantity,
    actualRate: Math.round(line.boqRate * (index === 1 && itemIndex < 2 ? 1.62 : 1.02)),
    vendorName: vendors.find((vendor) => vendor.id === line.vendorId)?.name,
  })),
}));

const checks: RecceCheck[] = [
  { id: 'civil', area: 'Civil/Flooring', label: 'Check slab level and incoming floor finish', result: 'Pass', measurement: '±4 mm over 2 m', notes: 'Screed can accommodate thresholds.', photoIds: [] },
  { id: 'electrical', area: 'Electrical Load/MEP', label: 'Verify electrical load and DB location', result: 'Pass', measurement: '32 kW sanctioned', notes: 'DB location marked at rear service wall.', photoIds: [] },
  { id: 'hvac', area: 'HVAC', label: 'Confirm fresh air and HVAC connection', result: 'Pass', measurement: '12 TR', notes: 'Diffuser positions to align with reflected ceiling plan.', photoIds: [] },
  { id: 'facade', area: 'Facade/Signage', label: 'Verify facade and sign band dimensions', result: 'Pass', measurement: '8400 × 950 mm', notes: '', photoIds: [] },
  { id: 'mall', area: 'Mall Guidelines', label: 'Confirm mall work permit and access window', result: 'Pass', measurement: '22:00–06:00', notes: 'Security pass required for night deliveries.', photoIds: [] },
];

const snags: Snag[] = [
  { id: 'SN-101', projectId: 'BLR-014', revision: version, title: 'Flush outlet faceplate at cash wrap', description: 'Remove the 3 mm gap and check the mounting screws.', trade: 'MEP/Electrical', contractorId: 'volt', priority: 'Medium', status: 'Verified', dueDate: dateToday(-1), openedAt: stamp(-4), position: { x: .76, y: .61 }, beforePhotoId: 'asset-before', afterPhotoId: 'asset-after', comments: [{ id: 'c-1', author: 'Aarav Mehta', postedAt: stamp(-1), text: 'Closure checked with the site electrician.' }] },
  { id: 'SN-102', projectId: 'BLR-014', revision: version, title: 'Stockroom fire-stop seal incomplete', description: 'Close the annular gap around the cable tray penetration.', trade: 'MEP/Electrical', contractorId: 'volt', priority: 'Critical', status: 'Open', dueDate: dateToday(1), openedAt: stamp(-3), position: { x: .27, y: .27 }, comments: [] },
  { id: 'SN-103', projectId: 'BLR-014', revision: version, title: 'Adjust fitting-room door closer', description: 'Door is catching at the jamb on the last 5 degrees.', trade: 'Carpentry', contractorId: 'grain', priority: 'High', status: 'In Progress', dueDate: dateToday(3), openedAt: stamp(-2), position: { x: .22, y: .68 }, comments: [] },
  { id: 'SN-201', projectId: 'MUM-028', revision: version, title: 'Overhead duct conflicts with ceiling grid', description: 'Confirm revised duct offset with the design team.', trade: 'HVAC', contractorId: 'air', priority: 'Critical', status: 'In Progress', dueDate: dateToday(2), openedAt: stamp(-4), position: { x: .72, y: .25 }, beforePhotoId: 'asset-duct', comments: [] },
  { id: 'SN-301', projectId: 'DEL-009', revision: version, title: 'Emergency exit clear width below drawing', description: 'Verify the mall-approved width before releasing joinery.', trade: 'Civil', contractorId: 'axis', priority: 'Critical', status: 'Open', dueDate: dateToday(), openedAt: stamp(-4), position: { x: .58, y: .82 }, comments: [] },
];

async function asset(id: string, url: string, details: AssetDetails): Promise<Asset & { blob: Blob }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load bundled demo evidence.');
  const blob = await response.blob();
  return { ...details, id, blob, byteSize: blob.size, mimeType: blob.type };
}

export async function buildDemoSeed(): Promise<DemoSeed> {
  const assets = await Promise.all([
    asset('asset-before', beforeUrl, { projectId: 'BLR-014', kind: 'photo', fileName: 'cash-wrap-before.jpg', capturedAt: stamp(-4), category: 'Snag', zone: 'Cash wrap', comparisonStage: 'Before', comparisonKey: 'cash-wrap-outlet' }),
    asset('asset-after', afterUrl, { projectId: 'BLR-014', kind: 'photo', fileName: 'cash-wrap-after.jpg', capturedAt: stamp(-1), category: 'Handover', zone: 'Cash wrap', comparisonStage: 'After', comparisonKey: 'cash-wrap-outlet' }),
    asset('asset-duct', deliveryUrl, { projectId: 'MUM-028', kind: 'photo', fileName: 'hvac-grn-014.jpg', capturedAt: stamp(-1), category: 'GRN/Material', zone: 'Rear service bay' }),
    asset('asset-recce', deliveryUrl, { projectId: 'DEL-009', kind: 'photo', fileName: 'site-survey-services.jpg', capturedAt: stamp(-6), category: 'Recce', zone: 'Service chase' }),
    asset('asset-drawing', samplePlan, { projectId: 'BLR-014', kind: 'drawing', fileName: 'A-101-retail-layout.svg', capturedAt: stamp(-9), zone: 'Architecture' }),
  ]);
  return {
    assets, boqs, vendors,
    records: {
      projects, snags,
      recce: projects.map((project, index) => ({
        id: 'recce-' + project.id, projectId: project.id, revision: version, surveyedOn: dateToday(-20 + index), surveyedBy: project.manager,
        checks: checks.map((check, checkIndex) => index === 2 && checkIndex === 2
          ? { ...check, result: 'Fail', notes: 'Mall landlord tie-in approval pending.', photoIds: ['asset-recce'] }
          : { ...check }),
      })),
      dailyReports: projects.map((project, index) => ({
        id: 'dpr-' + project.id, projectId: project.id, revision: version, date: dateToday(-1),
        summary: ['Completed cash wrap installation and lighting focus in the main sales area.',
          'Received GI duct sections and set out overhead containment.',
          'Rechecked landlord measurements and marked the revised exit width.'][index]!,
        weather: 'Indoor / dry', blockers: index === 2 ? 'Landlord MEP clearance pending.' : '',
        labor: [{ trade: 'Civil', headcount: 8 - index * 2 }, { trade: 'Carpentry', headcount: 5 }, { trade: 'MEP/Electrical', headcount: 4 }],
        progress: [{ boqLineId: project.id + '-CIV-001', percent: 87 - index * 19 }],
        deliveries: index === 1 ? [{ id: 'GRN-014', reference: 'GRN-014', description: '18 GI duct sections and 8 diffusers', vendorId: 'air', photoIds: ['asset-duct'] }] : [],
        photoIds: [],
      })),
      variations: [{ id: 'VO-001', revision: version, projectId: 'MUM-028', title: 'Relocate ceiling access panels', reason: 'Revised landlord duct route requires three additional access panels.', requestedOn: dateToday(-2), status: 'Pending Approval', lines: [{ id: 'vo-line-1', itemCode: 'HV-V01', trade: 'HVAC', description: 'Fire-rated access panels', uom: 'Nos', boqQuantity: 3, boqRate: 14000, actualRate: 0, executedQuantity: 0 }] }],
      drawings: [
        { id: 'DR-101-1', projectId: 'BLR-014', revision: version, drawingCode: 'A-101', title: 'Retail layout', version: 'v1.0', status: 'Superseded', uploadedAt: stamp(-9), assetId: 'asset-drawing', auditTrail: [{ id: 'au-1', status: 'Under Review', actor: 'Aarav Mehta', timestamp: stamp(-9), note: 'Released for design review.' }, { id: 'au-2', status: 'Superseded', actor: 'Aarav Mehta', timestamp: stamp(-3), note: 'GFC layout released.' }] },
        { id: 'DR-101-2', projectId: 'BLR-014', revision: version, drawingCode: 'A-101', title: 'Retail layout', version: 'GFC Approved', status: 'Approved', uploadedAt: stamp(-3), assetId: 'asset-drawing', auditTrail: [{ id: 'au-3', status: 'Approved', actor: 'Aarav Mehta', timestamp: stamp(-2), note: 'Site and design teams signed off the layout.' }] },
      ],
    },
    rateContracts: vendors.slice(0, 4).map((vendor, index) => ({
      id: 'RC-00' + (index + 1), vendorId: vendor.id, company, validFrom: dateToday(-80), validThrough: dateToday(90),
      lines: templates.filter((line) => line.vendorId === vendor.id).map((line) => ({ itemCode: line.itemCode, quantity: line.boqQuantity * 5, rate: line.boqRate })),
    })),
    purchaseOrders: boqs.flatMap((boq, index) => boq.lines.slice(0, 4).map((line, orderIndex) => {
      const committedQty = Math.round(line.boqQuantity * [.92, .98, .62][index]!);
      const total = committedQty * line.actualRate;
      return {
        id: 'PO-' + (101 + index * 10 + orderIndex), projectId: boq.projectId, vendorId: line.vendorId,
        date: dateToday(-8 + orderIndex), status: 'To Receive and Bill', docStatus: 1 as const, currency: 'INR', total, baseTotal: total,
        lines: [{ itemCode: line.itemCode, boqLineId: line.id, quantity: committedQty, uom: line.uom, rate: line.actualRate }],
      };
    })),
    purchaseRequests: [{ id: 'PR-104', projectId: 'BLR-014', date: dateToday(-1), requiredBy: dateToday(3), status: 'Draft', lines: [{ itemCode: 'LGT-005', boqLineId: 'BLR-014-LGT-005', quantity: 16, uom: 'Nos', rate: 4750 }] }],
  };
}
