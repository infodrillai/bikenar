# Backend Dockerfile for Bikaner Elite Dashboard API
FROM node:20-alpine

WORKDIR /app

# Install dependencies based on package.json and package-lock.json
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application source code
COPY . .

# Expose backend API port (matching existing PORT 3001)
EXPOSE 3001

# Start backend server
CMD ["node", "server.js"]
