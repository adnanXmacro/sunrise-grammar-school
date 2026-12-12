# Sunrise Grammar School - stage 1

Needs a free Cloudflare account and Node.js on a computer.

1. `npx wrangler@4 login`
2. `npx wrangler@4 d1 create sunrise` and paste the database_id into wrangler.jsonc
3. `npx wrangler@4 d1 execute sunrise --remote --file=schema.sql`
4. `npx wrangler@4 deploy`

## Create the first admin (use your own name and number)

    npx wrangler@4 d1 execute sunrise --remote --command "INSERT INTO users (login,name,role) VALUES ('01XXXXXXXXX','Your Name','admin')"

Open the site, press Sign up with that number, then:

    npx wrangler@4 d1 execute sunrise --remote --command "UPDATE users SET status='active' WHERE login='01XXXXXXXXX'"

## Speed test
Log in and out several times. In the Cloudflare dashboard open the Worker, then Metrics, and check CPU time.
Also look for "exceeded CPU" errors. The free limit is 10 ms.
