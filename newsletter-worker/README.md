# Newsletter helper (Cloudflare Worker)

The sign-up box on embstudioau.com sends email addresses to this small helper at
`https://subscribe.embstudioau.com`. It keeps the Resend key private, adds the person
to the Newsletter segment in Resend, and sends the welcome email (with an unsubscribe link).

Set it up once, **before** merging the page change. Takes about 15 minutes.

## 1. In Resend
1. **Segments** > create a segment called `Newsletter`. Copy its ID.
2. **API Keys** > create a key called `newsletter helper` with **Full access** (a "Sending access" key can't add contacts). Copy it; Resend only shows it once.

## 2. In Cloudflare
1. **Workers & Pages** > **Create** > **Create Worker**. Name it `emb-newsletter`, then **Deploy**.
2. **Edit code**. Delete what's there, paste everything from `worker.js`, then **Deploy**.
3. **Settings** > **Variables and Secrets** > add:
   | Name | Type | Value |
   | --- | --- | --- |
   | `RESEND_API_KEY` | Secret | the key from Resend |
   | `RESEND_SEGMENT_ID` | Text | the Newsletter segment ID |
   | `FROM_ADDRESS` | Text | `Mazey Blazey <news@mailing.embstudioau.com>` |
   | `REPLY_TO` | Text | optional: an inbox you read |
4. **Settings** > **Domains & Routes** > **Add** > **Custom domain** > `subscribe.embstudioau.com`.

## 3. Test
Merge the page change, open embstudioau.com, sign up with your own email. You should see
"You're in!", get the welcome email, and find yourself under Contacts in Resend.
