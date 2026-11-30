export async function describeImage(base64: string): Promise<string> {
  // Placeholder: integrate with a vision model (local LLM, OpenAI, etc.)
  return `Image (${Math.round(base64.length / 1024)} KB). Vision description not configured.`;
}

export async function ocrImage(base64: string): Promise<string> {
  // Placeholder: integrate with Tesseract.js or cloud OCR
  return "";
}
