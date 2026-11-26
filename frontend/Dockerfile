# Multi-stage build for Frontend (Vite + React)
# Stage 1: Build the production assets
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Serve using Nginx on existing port 5174
FROM nginx:alpine

# Copy custom nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy compiled static assets from build stage
COPY --from=build /app/dist /usr/share/nginx/html

# Expose frontend port (matching existing port 5174)
EXPOSE 5174

CMD ["nginx", "-g", "daemon off;"]
