# Guía de Despliegue en Cloudflare Workers + R2

Esta guía explica cómo desplegar el backend de facturación SRI en Cloudflare Workers con almacenamiento R2.

## Requisitos Previos

1. **Cuenta de Cloudflare** con plan Workers Paid (para R2)
2. **Wrangler CLI** instalado:
   ```bash
   npm install -g wrangler
   ```
3. **Autenticarse en Cloudflare**:
   ```bash
   wrangler login
   ```

## Configuración Inicial

### 1. Crear el Bucket R2

```bash
# Crear bucket para producción
wrangler r2 bucket create sri-factura-certificates

# Crear bucket para preview/desarrollo
wrangler r2 bucket create sri-factura-certificates-preview
```

### 2. Subir el Certificado P12 a R2

```bash
# Opción A: Subir desde archivo local
wrangler r2 object put sri-factura-certificates/alixon.p12 --file=./p12/alixon.p12

# Opción B: Subir codificado en base64 como secret
wrangler secret put P12_CERTIFICATE
# Luego pegar el contenido del archivo en base64
```

### 3. Configurar Secrets (Variables Sensibles)

```bash
# Configurar la contraseña del certificado
wrangler secret put SIGNATURAPWD
# Ingresa: M@uchiluisa1803

# Verificar secrets configurados
wrangler secret list
```

## Desarrollo Local

### Ejecutar en modo desarrollo (con hot-reload)

```bash
npm run dev:worker
```

Esto iniciará el servidor en `http://localhost:8787`

### Ver logs en tiempo real

```bash
npm run tail
```

## Despliegue a Producción

### 1. Compilar para Workers

```bash
npm run build:worker
```

### 2. Desplegar

```bash
# Desplegar a producción
npm run deploy:worker

# O con entorno explícito
npm run deploy:worker:prod
```

### 3. Verificar despliegue

```bash
# Ver información del worker
wrangler deployments list

# Hacer una petición de prueba
curl https://backend-sri-factura.tu-subdomain.workers.dev/health
```

## Configuración de Dominio Personalizado

### Opción A: Via wrangler.toml

Edita `wrangler.toml`:

```toml
[[routes]]
pattern = "facturacion.tu-dominio.com/*"
custom_domain = true
```

### Opción B: Via Dashboard

1. Ve a Cloudflare Dashboard
2. Workers & Pages
3. Tu Worker
4. Settings > Triggers > Custom Domains
5. Agrega tu dominio

## Configuración de Variables de Entorno

### Variables regulares (no sensibles)

Edita `wrangler.toml`:

```toml
[vars]
AMBIENTE = "prod"
PORT = "3001"
```

### Secrets (variables sensibles)

```bash
wrangler secret put NOMBRE_DEL_SECRET
```

## Gestión de R2

### Listar objetos en el bucket

```bash
wrangler r2 object list sri-factura-certificates
```

### Descargar un objeto

```bash
wrangler r2 object get sri-factura-certificates/alixon.p12 --file=./downloaded.p12
```

### Eliminar un objeto

```bash
wrangler r2 object delete sri-factura-certificates/alixon.p12
```

## Monitoreo y Logs

### Ver logs en tiempo real

```bash
npm run tail
```

### Ver métricas

Ve a: Cloudflare Dashboard > Workers & Pages > Tu Worker > Metrics

## Troubleshooting

### Error: "Certificado no encontrado"

- Verifica que el certificado esté en R2: `wrangler r2 object list sri-factura-certificates`
- O verifica el secret `P12_CERTIFICATE`

### Error: "Password incorrecto"

- Verifica el secret `SIGNATURAPWD` con: `wrangler secret list`

### Error: "Bucket not found"

- Crea el bucket R2: `wrangler r2 bucket create sri-factura-certificates`

### Error de límites (Free Tier)

- Cloudflare Workers tiene límites en la capa gratuita
- Verifica tu plan en: https://dash.cloudflare.com/sign-up/workers

## Endpoints del API

Una vez desplegado, tendrás acceso a:

- `GET /` - Información del API
- `GET /health` - Health check
- `POST /factura` - Generar y autorizar factura
- `POST /generate` - Generar XML
- `GET /prueba` - Endpoint de pruebas

## Estructura de Archivos para Workers

```
dist/
├── index.worker.js       # Entry point para Workers
├── index.worker.js.map   # Source map
├── routes/
│   ├── factura.route.worker.js
│   ├── generate.route.js
│   └── prueba.route.js
├── services/
│   ├── xml-proccess.service.js
│   └── r2.service.js
└── ...
```

## Consideraciones Importantes

1. **Certificados P12**: NUNCA versionarlos en Git. Siempre usar R2 o secrets.
2. **Ambientes**: Usa `test` para desarrollo y `prod` para producción.
3. **Límites**: Cloudflare Workers tiene límites de CPU (10ms en free tier).
4. **Cold Starts**: El primer request puede tardar más (cold start).
5. **R2 Storage**: Almacena los XML autorizados para auditoría.

## Actualización del Worker

Para actualizar el Worker después de cambios:

```bash
# 1. Hacer cambios
# 2. Compilar
npm run build:worker

# 3. Desplegar
npm run deploy:worker
```

El despliegue es instantáneo y no hay downtime.
