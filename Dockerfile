# Railway가 nixpacks 대신 Dockerfile을 우선 사용하길 원할 때를 위한 백업
FROM node:20-alpine

WORKDIR /app

# 의존성 캐시 최적화
COPY package*.json ./
RUN npm ci

# 소스 복사
COPY . .

# 클라이언트 빌드
RUN npm run build

# Railway는 PORT 환경변수를 자동 주입
ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]
