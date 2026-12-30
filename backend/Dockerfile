# ---------- Backend Dockerfile ----------
# Runtime léger : Node 22 (SQLite natif, ESM)
FROM node:22-alpine AS backend

# Créer utilisateur non-root pour de meilleurs droits sur le volume
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Installer les dépendances COPY d'abord (mise en cache Docker)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copier le code source
COPY src ./src

# S'assurer que le dossier data/ existe au démarrage (SQLite), inscriptible par appuser
RUN mkdir -p /app/data && chown -R appuser:appuser /app/data

# Passer en utilisateur non-root
USER appuser

# Exposer le port par défaut
EXPOSE 4001

# Santé de l'API
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:4001/api/health || exit 1

# Commande par défaut
CMD ["node", "src/index.js"]