function extraerSecuencial(pagoId) {
  const match = pagoId.match(/(?:Factura-)(\d+)/i);
  if (!match) throw new Error("El pago_id debe contener un número después de 'Factura-' para generar el secuencial");
  const n = parseInt(match[1], 10);
  return n.toString().padStart(9, "0").slice(-9);
}

// Pruebas
const casos = [
  "Factura-11208-1",
  "Factura-11208",
  "factura-99",
  "Factura-1-2",
];

for (const c of casos) {
  console.log(`${c}  →  ${extraerSecuencial(c)}`);
}
