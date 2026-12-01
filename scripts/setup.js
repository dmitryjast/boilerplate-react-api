const fs = require('fs')
const readline = require('readline')
const crypto = require('crypto')

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
})

const question = (text) => new Promise((resolve) => rl.question(text, resolve))

async function setup() {
  console.log('\n🚀 Boilerplate API Setup\n')

  const generatedSecret = crypto.randomBytes(64).toString('hex')

  const config = {
    NODE_ENV: await question('Environment (default: dev or prod for production): ') || 'dev',
    PORT: await question('Server port (default: 3000): ') || '3000',
    DB_HOST: await question('Database host (default: localhost): ') || 'localhost',
    DB_PORT: await question('Database port (default: 5432): ') || '5432',
    DB_NAME: await question('Database name: '),
    DB_USERNAME: await question('Database username (default: postgres): ') || 'postgres',
    DB_PASSWORD: await question('Database password: '),
    JWT_SECRET: await question('JWT secret (press Enter to use generated): ') || generatedSecret,
    JWT_EXPIRES_IN: await question('JWT expires in (default: 7d): ') || '7d',
    FRONTEND_URL: await question('Frontend URL (default: http://localhost:5173): ') || 'http://localhost:5173',
    PUBLIC_URL: await question('Public URL of this API, for links to uploaded files (press Enter for http://localhost:<port>): '),
    SMTP_HOST: await question('SMTP host (e.g. smtp.gmail.com): '),
    SMTP_PORT: await question('SMTP port (default: 587): ') || '587',
    SMTP_USER: await question('SMTP username (email): '),
    SMTP_PASSWORD: await question('SMTP password: '),
    SMTP_FROM: await question('SMTP from email (press Enter to use SMTP username): '),
    CONTACT_EMAIL: await question('Contact form recipient email (press Enter to use SMTP from email): '),
    EMAIL_VERIFICATION_METHOD: await question('Email verification method (link/code, default: link): ') || 'link',
    TRUST_PROXY: await question('How many proxies are in front of the API? Used to get the real client IP for rate limiting.\n  0 = none, requests come straight to the API\n  1 = Cloudflare or nginx\n  2 = Cloudflare + nginx\nNumber of proxies (default: 0): ') || '0',
  }

  // If PUBLIC_URL is empty — use localhost with the server port
  if (!config.PUBLIC_URL) {
    config.PUBLIC_URL = `http://localhost:${config.PORT}`
  }

  // If SMTP_FROM is empty — use SMTP_USER
  if (!config.SMTP_FROM) {
    config.SMTP_FROM = config.SMTP_USER
  }

  // If CONTACT_EMAIL is empty — use SMTP_FROM
  if (!config.CONTACT_EMAIL) {
    config.CONTACT_EMAIL = config.SMTP_FROM
  }

  const envContent = Object.entries(config)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n\n')

  fs.writeFileSync('.env', envContent)

  console.log(`\n🔑 Generated JWT secret: ${generatedSecret}\n`)
  console.log('✅ .env file created successfully!')

  rl.close() // Close before seed so seed can accept user input

  const { execSync } = require('child_process')

  console.log('\n⚡ Running seeds...\n')

  try {
    execSync('npm run seed', { stdio: 'inherit' })
  } catch (err) {
    console.error('❌ Seed failed. Run "npm run seed" manually.')
  }
}

setup()