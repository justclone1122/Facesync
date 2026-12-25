FROM node:20-slim
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
COPY api ./api
COPY lib ./lib
ENV PORT=4173
EXPOSE 4173
CMD ["node", "server.js"]
