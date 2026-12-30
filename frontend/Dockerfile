# ---------- Frontend Dockerfile ----------
# Build Vite + React, puis servir avec Nginx léger
FROM node:22-alpine AS frontend-build

WORKDIR /app

# Installer les dépendances (mise en cache Docker)
COPY package.json package-lock.json ./
RUN npm ci

# Copier le code source
COPY . .

# Build de production
RUN npm run build

# ---------- Stage de production ----------
# Nginx officiel (alpine) pour servir les fichiers statiques Vite
FROM nginx:alpine AS frontend-run

# Copier les artefacts du build
COPY --from=frontend-build /app/dist /usr/share/nginx/html

# Copier la config nginx personnalisée (optionnel : proxy vers backend si besoin)
# On expose le port 80 par défaut de nginx
EXPOSE 5174

# Note : dans docker-compose, on peut mapper le port 5174 vers le 80 de nginx
# ou laisser nginx sur 80 et le frontend accéder au backend via le réseau Docker.
# Ici on laisse nginx sur son port 80 et on mappe 5174 hôte -> 80 conteneur via compose.