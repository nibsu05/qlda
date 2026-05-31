FROM node:20-alpine

WORKDIR /app

# Cài dependencies hệ thống cần thiết cho Prisma
RUN apk add --no-cache openssl libc6-compat

# Cài dependencies trước để tận dụng cache
COPY package.json package-lock.json ./
RUN npm ci

# Copy source
COPY prisma ./prisma
COPY src ./src

# Generate Prisma client
RUN npx prisma generate

# Giảm kích thước image
RUN npm prune --omit=dev

ENV NODE_ENV=production
ENV PORT=3001

EXPOSE 3001

# Prisma client đã nằm trong node_modules (npm ci). Khi chạy lần đầu cần migrate/seed bên ngoài.
CMD ["node", "src/index.js"]
