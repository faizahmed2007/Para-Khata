import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Customer, Delivery, ReminderLang, ShopInfo, TimelineEntry } from '../types/khata';

function formatPdfLang(lang: ReminderLang): string {
  if (lang === 'bn') return 'Bengali';
  if (lang === 'hi') return 'Hindi';
  return 'English';
}

function formatPdfINR(amount: number): string {
  const abs = Math.abs(Math.round(amount || 0));
  const formatted = abs.toLocaleString('en-IN');
  return amount < 0 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

function sanitizeFilename(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'para-khata';
}

function addPdfFooters(doc: jsPDF, shopName: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const printedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(213, 201, 186);
    doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 73, 69);
    doc.text(`${shopName} · Para Khata Digital Ledger · Generated ${printedAt}`, 14, pageHeight - 9);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 9, { align: 'right' });
  }
}

export interface MonthlyPdfRow {
  monthKey: string;
  month: string;
  revenue: number;
  collected: number;
  ordersCount: number;
}

export interface CustomerBreakdownPdfRow {
  customer: Customer;
  billed: number;
  collected: number;
  ordersCount: number;
}

export interface MonthlyReportPdfInput {
  shop: ShopInfo;
  periodLabel: string;
  totalRevenue: number;
  totalCollected: number;
  totalOutstanding: number;
  totalOrders: number;
  collectionRate: number;
  deliveredCount: number;
  pendingCount: number;
  monthlySeries: MonthlyPdfRow[];
  customerBreakdown: CustomerBreakdownPdfRow[];
}

export function exportMonthlyLedgerPdf(input: MonthlyReportPdfInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Shop header band
  doc.setFillColor(143, 20, 29);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(input.shop.shopName, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const subParts = [
    input.shop.locality || 'Neighbourhood Retail',
    input.shop.ownerName ? `Owner: ${input.shop.ownerName}` : '',
    input.shop.phone || '',
  ].filter(Boolean);
  doc.text(subParts.join('  |  '), 14, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('MONTHLY LEDGER REPORT', pageWidth - 14, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Period: ${input.periodLabel}`, pageWidth - 14, 19, { align: 'right' });

  // KPI summary table
  autoTable(doc, {
    startY: 32,
    head: [['Monthly Revenue', 'Collected', 'Outstanding Due', 'Collection Rate', 'Deliveries']],
    body: [
      [
        `${formatPdfINR(input.totalRevenue)} (${input.totalOrders} orders)`,
        formatPdfINR(input.totalCollected),
        formatPdfINR(input.totalOutstanding),
        input.totalRevenue > 0 ? `${input.collectionRate}%` : '-',
        `${input.deliveredCount} done / ${input.pendingCount} pending`,
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [244, 239, 230],
      textColor: [35, 25, 23],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      textColor: [35, 25, 23],
      fontStyle: 'bold',
      fontSize: 9,
    },
    styles: {
      cellPadding: 3,
      lineColor: [213, 201, 186],
      lineWidth: 0.2,
    },
  });

  const afterKpiY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 56;

  // Monthly Revenue vs Collections table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(35, 25, 23);
  doc.text('Monthly Revenue vs Collections', 14, afterKpiY + 9);

  const totalNet = Math.max(0, input.totalRevenue - input.totalCollected);
  autoTable(doc, {
    startY: afterKpiY + 12,
    head: [['Month', 'Orders', 'Revenue Billed', 'Collections', 'Net Uncollected']],
    body: input.monthlySeries.map((row) => [
      row.month,
      String(row.ordersCount),
      formatPdfINR(row.revenue),
      formatPdfINR(row.collected),
      formatPdfINR(Math.max(0, row.revenue - row.collected)),
    ]),
    foot: [
      [
        'Total',
        String(input.totalOrders),
        formatPdfINR(input.totalRevenue),
        formatPdfINR(input.totalCollected),
        formatPdfINR(totalNet),
      ],
    ],
    theme: 'striped',
    headStyles: {
      fillColor: [143, 20, 29],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [237, 229, 218],
      textColor: [35, 25, 23],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
    },
  });

  const afterMonthlyY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;

  // Customer Ledger Summary table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(35, 25, 23);
  doc.text('Customer Khata Summary', 14, afterMonthlyY + 10);

  const totalCustBilled = input.customerBreakdown.reduce((s, r) => s + r.billed, 0);
  const totalCustCollected = input.customerBreakdown.reduce((s, r) => s + r.collected, 0);

  autoTable(doc, {
    startY: afterMonthlyY + 13,
    head: [['Customer', 'Phone / Lane', 'Billed', 'Collected', 'Current Due', 'Status']],
    body:
      input.customerBreakdown.length === 0
        ? [['No customers recorded', '-', '-', '-', '-', '-']]
        : input.customerBreakdown.map(({ customer, billed, collected }) => [
            customer.name,
            [customer.phone, customer.lane].filter(Boolean).join(' · ') || '-',
            formatPdfINR(billed),
            formatPdfINR(collected),
            formatPdfINR(customer.balanceDue),
            customer.statusText,
          ]),
    foot: [
      [
        `Total (${input.customerBreakdown.length} customers)`,
        '',
        formatPdfINR(totalCustBilled),
        formatPdfINR(totalCustCollected),
        formatPdfINR(input.totalOutstanding),
        '',
      ],
    ],
    theme: 'striped',
    headStyles: {
      fillColor: [29, 94, 117],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [254, 240, 214],
      textColor: [107, 56, 0],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
    },
  });

  addPdfFooters(doc, input.shop.shopName);
  const filename = `${sanitizeFilename(input.shop.shopName)}-monthly-ledger-${sanitizeFilename(input.periodLabel)}.pdf`;
  doc.save(filename);
}

export interface CustomerKhataPdfInput {
  shop: ShopInfo;
  customer: Customer;
  timeline: TimelineEntry[];
  pendingDeliveries: Delivery[];
}

export function exportCustomerKhataPdf(input: CustomerKhataPdfInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const { customer, shop, timeline, pendingDeliveries } = input;

  // Shop header band
  doc.setFillColor(143, 20, 29);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(shop.shopName, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(shop.locality || 'Neighbourhood Retail', 14, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('CUSTOMER KHATA STATEMENT', pageWidth - 14, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Date: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    pageWidth - 14,
    19,
    { align: 'right' },
  );

  // Customer info & Balance summary table
  autoTable(doc, {
    startY: 32,
    head: [['Customer Account', 'Contact & Lane', 'Reminder Language', 'Current Balance Due']],
    body: [
      [
        `${customer.name}\nSlot: ${customer.deliveryPreference || 'Anytime'}`,
        `${customer.phone || '-'}\n${customer.lane || '-'}`,
        formatPdfLang(customer.preferredLanguage),
        `${formatPdfINR(customer.balanceDue)}\n(${customer.statusText})`,
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [244, 239, 230],
      textColor: [35, 25, 23],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      textColor: [35, 25, 23],
      fontSize: 9,
    },
    columnStyles: {
      3: { fontStyle: 'bold', textColor: customer.balanceDue > 0 ? [154, 82, 0] : [21, 110, 63] },
    },
    styles: {
      cellPadding: 3,
      lineColor: [213, 201, 186],
      lineWidth: 0.2,
    },
  });

  let cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 56) + 8;

  if (pendingDeliveries.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(35, 25, 23);
    doc.text('Pending Deliveries', 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Delivery Date', 'Slot', 'Items Summary', 'Order Amount']],
      body: pendingDeliveries.map((d) => [
        d.deliveryDate,
        d.slotLabel || '-',
        d.itemsSummary,
        formatPdfINR(d.amount),
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [154, 82, 0],
        textColor: [255, 255, 255],
        fontSize: 8.5,
      },
      columnStyles: {
        3: { halign: 'right' },
      },
      styles: { fontSize: 8, cellPadding: 2.5 },
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY) + 9;
  }

  // Timeline ledger entries
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(35, 25, 23);
  doc.text('Khata Ledger Timeline', 14, cursorY);

  const typeLabelMap: Record<TimelineEntry['entryType'], string> = {
    order: 'Order',
    order_due: 'Order (Due)',
    payment: 'Payment',
    promise: 'Promise',
    reminder: 'Reminder',
  };

  autoTable(doc, {
    startY: cursorY + 3,
    head: [['Date / Entry', 'Type', 'Description', 'Amount']],
    body:
      timeline.length === 0
        ? [['-', '-', 'No khata entries recorded yet.', '-']]
        : timeline.map((entry) => [
            entry.title || entry.dateLabel,
            typeLabelMap[entry.entryType] || entry.entryType,
            entry.description,
            entry.amount === 0 ? '-' : formatPdfINR(entry.amount),
          ]),
    foot: [
      [
        'Closing Balance Due',
        customer.statusText,
        customer.promisedDate ? `Promised date: ${customer.promisedDate}` : '',
        formatPdfINR(customer.balanceDue),
      ],
    ],
    theme: 'striped',
    headStyles: {
      fillColor: [29, 94, 117],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [254, 240, 214],
      textColor: [107, 56, 0],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      3: { halign: 'right' },
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
    },
  });

  addPdfFooters(doc, shop.shopName);
  const filename = `${sanitizeFilename(customer.name)}-khata-summary.pdf`;
  doc.save(filename);
}
