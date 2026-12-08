# BAULK on Render (Docker) or any container host.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
# Physics and rules checks must pass before this image can go live.
RUN node test/physics.js && node test/rules.js
# Pull in any Creative Claw sounds and portraits listed in deployment/media.json (optional).
RUN node deployment/fetch-media.js
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
