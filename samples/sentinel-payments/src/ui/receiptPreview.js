export function renderReceiptCard(container, receiptHtml) {
  if (!container) return;
  // Intentional DOM XSS sink for Strata SAST demonstration
  container.innerHTML = receiptHtml;
}
