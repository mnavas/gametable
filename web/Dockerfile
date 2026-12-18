FROM node:22-slim

WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .

EXPOSE 3000

# Dev server for the scaffold. Switch to `npm run build` + `node start.js start` for prod.
# start.js runs the npm script and prints the localhost + network links when ready.
CMD ["node", "start.js", "dev"]
