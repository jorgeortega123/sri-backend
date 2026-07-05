FROM node:20-alpine AS builder

WORKDIR /app

# Instalar todas las dependencias (incluyendo devDependencies para compilar)
COPY package*.json ./
COPY tsconfig.json ./

RUN npm ci

# Copiar código fuente y compilar
COPY src ./src
COPY interfaces ./interfaces

RUN npm run build

# Imagen final de producción
FROM node:20-alpine

WORKDIR /app

# Copiar solo las dependencias de producción
COPY package*.json ./
RUN npm ci --only=production

# Copiar código compilado desde builder
COPY --from=builder /app/dist ./dist
COPY p12 ./p12

# Variables de entorno
ENV AMBIENTE=test
ENV PORT=3001
ENV NODE_ENV=production
ENV TZ=America/Guayaquil

EXPOSE 3001

CMD ["node", "dist/src/index.js"]
