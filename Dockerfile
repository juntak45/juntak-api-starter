FROM node:20-alpine

WORKDIR /app

COPY mcp-server/package.json ./mcp-server/package.json
COPY mcp-server/server.js ./mcp-server/server.js
COPY mcp-server/test-mcp.mjs ./mcp-server/test-mcp.mjs

ENV NODE_ENV=production

ENTRYPOINT ["node", "/app/mcp-server/server.js"]
