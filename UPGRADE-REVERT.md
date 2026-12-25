# Upgrade 2026-12-25: kya badla aur wapis kaise karein

Yeh sab kaam `main` mein merge ho chuka hai. Database mein sirf ek khana bara
kiya gaya hai (`notification.message`). Woh purane code ke saath bhi chalta hai, is liye revert par
migration wapis karne ki zaroorat nahi.

## Sab kuch wapis

```powershell
git revert --no-edit 61e5213..HEAD
```

Yeh code ko bilkul upgrade se pehle wali halat (`61e5213`) par le aata hai aur history mehfooz
rehti hai. Is ke baad `npm run build` chalayein. Agar baad mein aur commits bhi hue hon to woh
bhi wapis chale jayenge.

Purani build `.next.bak-20261225-before-upgrade` mein rakhi hai (us mein cache bhi hai, is liye bari hai).

## Sirf admin-driven store wala kaam wapis (deals, own products, contact, dashboard)

```powershell
git revert --no-edit 7428ce9..HEAD
```

## Sirf ek cheez wapis

Neeche ki commands se pehle upar wali command chala lein, kyun ke baad ka kaam inhi files par hai.

`main` par reh kar neeche table se poori command chalayein. Kuch changes doosron par
bane hain, is liye un ki command mein ek se zyada code hain, isi order mein. Matlab un ke saath
woh doosre changes bhi wapis chale jayenge. Har command alag copy mein test ki gayi hai.

Ek waqt mein ek hi command chalayein. Do ya zyada commands ek ke baad ek chalane par git
conflict dikha sakta hai: us waqt `git revert --abort` pehli halat wapis le aata hai.

Revert ke baad `npm run build` dobara chalayein.

| Change | Wapis karne ki command |
|---|---|
| Escape JSON-LD so URL text cannot inject scripts | `git revert 6876d6b` |
| Stop exposing cost prices and suppliers in public product data | `git revert 474a507 593d74e 20ac6df 0e58c33 82b3752` |
| Require admin login for the ship-notification endpoint | `git revert 474a507 593d74e 0e58c33 e6ae663` |
| Rate limit orders and admin setup, bound the limiter's memory | `git revert 474a507 ba1f1b0 b8fc474 af8f30a 593d74e 0e58c33 4494bbb d8d6497` |
| Never send the saved SMTP password back to the browser | `git revert 91ff1dd` |
| End sessions on block, role change or password reset; limit reset guesses | `git revert 474a507 593d74e 0e58c33 4494bbb` |
| Add Admin, Editor and Viewer roles with a team list | `git revert 474a507 593d74e 0e58c33` |
| Drop stale search replies and wait for two characters | `git revert 57c1747` |
| Lazy-load below-the-fold images and skip hover photos on phones | `git revert fbcc661` |
| Load only the 8 products each homepage section shows | `git revert 20d6c7c` |
| Refresh the whole cart with one request instead of one per product | `git revert 20ac6df` |
| Paginate and search admin orders on the server | `git revert 593d74e` |
| Show product and admin skeletons while loading | `git revert e851030 b8c27fe` |
| Undo a wishlist change the server rejects and prompt guests to log in | `git revert 67aa03d` |
| Fade between storefront pages | `git revert bc3cbb1` |
| Match the shop skeleton to the real grid | `git revert e851030` |
| Stop a repeated checkout from creating a second order | `git revert ba1f1b0 b8fc474 af8f30a` |
| Time out dead mail servers and pause services that keep failing | `git revert ba1f1b0 b8fc474` |
| Add structured JSON logs for orders, outages and server errors | `git revert ba1f1b0` |
| Track p95 API times on a Site Health page and add a health check | `git revert 474a507` |
| Add database backup script | `git revert 1e7db72 b695794` |
| Add post-deploy check that restores the previous build | `git revert bc27136` |
| Add API integration tests for access, pricing, sessions and duplicate orders | `git revert 1e7db72` |
| Stop the order tracking page from jumping while it loads | `git revert 5d734cf` |
| Record the new conventions in project memory | `git revert 6b60d55` |

## Mobile UI aur rang

Yeh changes sab se baad mein hue aur aapas mein jure hain. Is liye:

- Sirf mobile UI aur rang wapis: `git revert 2efeeea 5042d7c 5d8e82d 3857b4a 3fe1d5e 46c425d 3f9c1d0`
- Upar table ki koi command chalani ho aur conflict aaye, to pehle yeh wali chalayein.

## Roles

`viewer` aur `editor` database mein `User.role` ki value hain. Roles wala change revert karne se
pehle Customers > Team mein un logon ko `customer` kar dein. Na karein to bhi woh sirf aam
customer ban jate hain, admin access nahi milti.

## cPanel par deploy ke baad

Naya build lagane se pehle purana rakhein, phir check chalayein. Site theek na chale to script
purana build khud wapis laga deti hai:

```bash
mv .next .next.bak-$(date +%Y%m%d-%H%M)
# ... naya .next upload + extract, bash after-upload.sh, app restart ...
bash scripts/check-or-rollback.sh https://safari-perfumes.com
```

## Backup

Local: `npm run db:backup`. Live site ke liye cPanel > Cron Jobs mein roz ek dafa:

```bash
cd ~/safariperfumes && node --env-file=.env scripts/backup-db.mjs
```

File `backups/` mein banti hai, aakhri 14 rakhi jati hain. Is mein customers ka data hota hai:
kisi public folder mein na rakhein, aur ek copy server se bahar bhi rakhein.
