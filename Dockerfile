# Use a lean Node.js image
FROM node:20-slim

# Install basic tools (if needed for any future shell commands)
RUN apt-get update && apt-get install -y \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Create app directory
WORKDIR /app

# Copy package files and install production dependencies
COPY package*.json ./
RUN npm install --omit=dev

# Copy the rest of the application code
COPY . .

# Expose the Gallery Server port
EXPOSE 8383

# Set default environment variables (can be overridden at runtime)
ENV NODE_ENV=production
ENV BACKEND_URL=https://api.voxelarchitect.ai

# The entrypoint for MCP is always the server script.
# We use node directly to ensure stdio is clean.
ENTRYPOINT ["node", "index.js"]
