# Documentación SRI - Servicios de Facturación Electrónica

## Tabla de Contenidos
- [Tipos de Identificación](#tipos-de-identificación)
- [Formas de Pago](#formas-de-pago)
- [Códigos de Impuestos](#códigos-de-impuestos)
- [Ejemplos de Request](#ejemplos-de-request)

---

## Tipos de Identificación

### Códigos SRI para Tipo de Identificación del Comprador

| Código | Descripción | Formato | Ejemplo |
|--------|-------------|---------|---------|
| **04** | RUC | 13 dígitos | `0504357930001` |
| **05** | Cédula (RUC persona natural) | 10 dígitos | `1712345678` |
| **06** | Pasaporte | Alfanumérico | `AB1234567` |
| **07** | Consumidor Final | 13 dígitos (fijo) | `9999999999999` |
| **08** | Identificación del Exterior | Alfanumérico | `EXT123456` |

### Reglas de Negocio Implementadas

#### Detección Automática de Tipo de Identificación
El sistema detecta automáticamente el tipo según el número de dígitos del campo `ruc`:

| Dígitos | Tipo | Código | RUC formateado | Razón Social |
|---------|------|--------|----------------|--------------|
| **13** | RUC | 04 | El mismo | Nombre del cliente |
| **10** | Cédula | 05 | El mismo | Nombre del cliente |
| **Vacío** | Consumidor Final | 07 | `9999999999999` | `CONSUMIDOR FINAL` |
| **Otro** | Pasaporte | 06 | El mismo | Nombre del cliente |

**Nota:** El campo siempre se llama `ruc` en el request, pero el sistema determina el tipo correcto según los dígitos.

---

## Formas de Pago

### Tabla de Formas de Pago Válidas (SRI)

| Código | Descripción | Nombres aceptados (case-insensitive) |
|--------|-------------|-------------------------------------|
| **01** | Sin utilización del sistema financiero | `efectivo`, `cash`, `cheque`, `giro` |
| **15** | Compensación de deudas | `compensacion`, `compensación`, `compensation` |
| **16** | Tarjeta de débito | `tarjeta de debito`, `debito`, `debit`, `debit card` |
| **17** | Dinero electrónico | `dinero electronico`, `transferencia`, `deposito`, `ach transfer` |
| **18** | Tarjeta prepago | `tarjeta prepago`, `prepaid card` |
| **19** | Tarjeta de crédito | `tarjeta de credito`, `credito`, `credit`, `credit card` |
| **20** | Otros con sistema financiero | `otros`, `other` |
| **21** | Endoso de títulos | `endoso`, `endorsement` |

### Ejemplos de Uso

```json
{
  "forma_pago": "Efectivo"        // Código 01
}
```

```json
{
  "forma_pago": "Tarjeta de crédito"  // Código 19
}
```

```json
{
  "forma_pago": "transferencia"   // Código 17
}
```

### Notas Importantes
- El campo es **case-insensitive** (mayúsculas/minúsculas indistintas)
- Se aceptan variaciones en español e inglés
- Si se envía una forma de pago no reconocida, se retorna error 400

---

## Códigos de Impuestos (IVA)

### Tarifas de IVA Ecuador

| Código | Porcentaje | Código Porcentaje | Tarifa | Uso |
|--------|------------|-------------------|--------|-----|
| 2 | IVA | 4 | 15% | Tarifa general (productos y servicios) |
| 2 | IVA | 3 | 12% | Tarifa reducida (casos especiales) |
| 2 | IVA | 0 | 0% | Exento de IVA |

### Implementación Actual
El sistema usa actualmente **IVA 15%** (tarifa general) para todos los artículos:

```javascript
{
  codigo: 2,
  codigoPorcentaje: 4,  // 15%
  tarifa: 15.0,
  baseImponible: subtotal,
  valor: iva
}
```

---

## Ejemplos de Request

### Request Completo - Consumidor Final con Efectivo

```json
POST /factura
Content-Type: application/json

{
  "pago_id": "ACC-PAY-2026-00011",
  "fecha": "2026-02-02",
  "forma_pago": "Efectivo",
  "monto_pagado": 25.30,
  "moneda": "USD",
  "cliente": {
    "codigo": "Jorge Ortega",
    "nombre": "Jorge Ortega",
    "ruc": "",
    "email": "",
    "telefono": "",
    "direccion": "Tumbaco",
    "numero": "0962716235"
  },
  "facturas": [
    {
      "factura_id": "ACC-SINV-2026-00015",
      "fecha_factura": "2026-02-02",
      "monto_factura": 25.30,
      "monto_pagado": 25.30,
      "subtotal": 22.00,
      "total_impuestos": 3.30,
      "descuento": 0,
      "total": 25.30,
      "articulos": [
        {
          "codigo": "SKU002",
          "nombre": "Laptop",
          "cantidad": 1,
          "precio": 10.00,
          "total": 10.00
        },
        {
          "codigo": "SKU003",
          "nombre": "Mouse",
          "cantidad": 1,
          "precio": 12.00,
          "total": 12.00
        }
      ]
    }
  ]
}
```

### Request - Cliente con RUC y Transferencia

```json
POST /factura
Content-Type: application/json

{
  "pago_id": "ACC-PAY-2026-00012",
  "fecha": "2026-02-02",
  "forma_pago": "Transferencia",
  "monto_pagado": 100.00,
  "moneda": "USD",
  "cliente": {
    "codigo": "EMP001",
    "nombre": "Empresa ABC S.A.",
    "ruc": "0504357930001",
    "email": "contacto@empresa.com",
    "telefono": "022345678",
    "direccion": "Quito, Ecuador",
    "numero": ""
  },
  "facturas": [
    {
      "factura_id": "ACC-SINV-2026-00016",
      "fecha_factura": "2026-02-02",
      "monto_factura": 100.00,
      "monto_pagado": 100.00,
      "subtotal": 86.96,
      "total_impuestos": 13.04,
      "descuento": 0,
      "total": 100.00,
      "articulos": [
        {
          "codigo": "SERV001",
          "nombre": "Servicio Profesional",
          "cantidad": 1,
          "precio": 86.96,
          "total": 86.96
        }
      ]
    }
  ]
}
```

### Request - Cliente con Cédula y Tarjeta de Crédito

```json
POST /factura
Content-Type: application/json

{
  "pago_id": "ACC-PAY-2026-00013",
  "fecha": "2026-02-02",
  "forma_pago": "Tarjeta de crédito",
  "monto_pagado": 50.00,
  "moneda": "USD",
  "cliente": {
    "codigo": "CLIENTE001",
    "nombre": "Juan Pérez",
    "ruc": "1712345678",
    "email": "juan@gmail.com",
    "telefono": "0991234567",
    "direccion": "Cuenca, Ecuador",
    "numero": ""
  },
  "facturas": [
    {
      "factura_id": "ACC-SINV-2026-00017",
      "fecha_factura": "2026-02-02",
      "monto_factura": 50.00,
      "monto_pagado": 50.00,
      "subtotal": 43.48,
      "total_impuestos": 6.52,
      "descuento": 0,
      "total": 50.00,
      "articulos": [
        {
          "codigo": "PROD001",
          "nombre": "Camisa",
          "cantidad": 2,
          "precio": 21.74,
          "total": 43.48
        }
      ]
    }
  ]
}
```

---

## Response Exitoso

```json
{
  "success": true,
  "data": {
    "pago_id": "ACC-PAY-2026-00011",
    "claveAcceso": "0202202601050435793000100200000000000111234567816",
    "estado": "AUTORIZADO",
    "fechaAutorizacion": "2026-02-02T21:30:00-05:00",
    "numeroFactura": "0504357930001-001-002-000000011",
    "xml": "<?xml version=\"1.0\" encoding=\"UTF-8\"?>...",
    "totales": {
      "subtotal": 22.00,
      "iva": 3.30,
      "descuento": 0,
      "total": 25.30
    }
  }
}
```

---

## Estados de Autorización SRI

| Estado | Descripción |
|--------|-------------|
| `AUTORIZADO` | Factura autorizada correctamente |
| `NO AUTORIZADO` | Factura rechazada por el SRI |
| `EN PROCESO` | Pendiente de confirmación |

---

## Errores Comunes

### Error 400 - Validación

```json
{
  "success": false,
  "error": "Forma de pago no reconocida: 'Bitcoin'",
  "field": "forma_pago"
}
```

### Error 400 - Sin artículos

```json
{
  "success": false,
  "error": "Debe haber al menos un artículo en las facturas"
}
```

### Error 400 - Más de una factura

```json
{
  "success": false,
  "error": "Solo se permite una factura por request. Enviado: 2"
}
```

---

## Referencias

- **Especificaciones Técnicas SRI**: Tabla 12 del Anexo 1
- **Ambiente de Pruebas**: `https://celcer.sri.gob.ec/`
- **Ambiente de Producción**: `https://cel.sri.gob.ec/`
