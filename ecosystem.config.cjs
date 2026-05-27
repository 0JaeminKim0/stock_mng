module.exports = {
  apps: [
    {
      name: 'trading-journal',
      script: 'node',
      args: 'server/index.js',
      cwd: '/home/user/webapp',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        // 로컬 테스트시 여기에 DATABASE_URL, OPENAI_API_KEY 추가 가능
      },
      watch: false,
      instances: 1,
      exec_mode: 'fork',
    },
  ],
};
