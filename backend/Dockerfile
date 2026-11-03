FROM node:20-alpine

WORKDIR /app

# Copy pre-installed node_modules and pre-compiled dist directly (zero download time)
COPY package*.json ./
COPY node_modules ./node_modules
COPY prisma ./prisma
COPY dist ./dist

EXPOSE 4000

ENV NODE_ENV=production
ENV PORT=4000

CMD ["node", "dist/server.js"]
