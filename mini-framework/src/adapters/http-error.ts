// Formato común del detalle de un error HTTP, compartido por los adaptadores.

// El servicio a veces pega dos frases sin espacio ("...limit errorNo fallback...").
// Una minúscula seguida de una palabra con mayúscula y un espacio marca ese corte.
const GLUED_SENTENCE = /([a-z])([A-Z][a-z]* [a-z])/g;

/** Primera línea del mensaje, con las frases pegadas separadas por un espacio. */
export function httpErrorDetail(status: number, message: string): string {
  const firstLine = message.split("\n")[0] ?? "";
  return `HTTP ${status}: ${firstLine.replace(GLUED_SENTENCE, "$1 $2")}`;
}
