FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
COPY node_modules ./node_modules
COPY dist ./dist
COPY public ./public

EXPOSE 3050

ENV NODE_ENV=production
ENV PORT=3050
ENV IS_DOCKER=true

CMD ["node", "dist/server.js"]
