// Shared by the server (what's charged) and the pay forms (what's shown). Amounts in paise.
// 18% GST on top of the fee, shown as 9% CGST + 9% SGST.
export const GST_PCT = 18;
export const gstOn = (p: number) => Math.round((p * GST_PCT) / 100);
export const cgstOf = (gst: number) => Math.floor(gst / 2); // SGST = gst - CGST, same split as the receipt

// The least a student pays to enrol (or the whole fee if it's smaller). The rest stays as a balance
// and the course unlocks once it's paid; the balance itself can be paid in any parts.
export const MIN_ENROL = 1000_00;
