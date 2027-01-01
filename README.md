# Budget Tracker

A private budget app for a computer and a phone. It tracks cash, foreign currency and gold in Egyptian pounds, with bills, limits, goals, forecasts and zakat. No server, no packages and no trackers.

**This repository holds only the app and public market prices.** Your budget is encrypted on your device with your passcode, then saved in a separate private repository that you choose.

## How it works
- **Website:** GitHub Pages serves the files of the `main` branch as they are. There is no build step.
- **Your data:** encrypted with AES-256-GCM in your private repository, one file for each kind of record. GitHub can't read it. **Nobody can reset the passcode.**
- **Prices:** world gold and currencies are read live. A scheduled job adds prices from Egypt and publishes them on the `prices` branch.
- **Offline:** the app opens without internet and shows your last figures. Saving needs a connection.

## Set up your own
You need a GitHub account.

1. Copy this repository to your account, as a public repository, and turn on the website: **Settings > Pages**, branch **main**, folder **/ (root)**.
2. Start the price job once: **Actions > Prices > Run workflow**. GitHub decides when the scheduled runs really start, often hours apart. Don't make the job run nonstop. For fresher Egyptian prices, the app also asks a small reader on Cloudflare (`READER` in `prices.js`), which answers only this website. In a copy of your own it stays silent, and the file of the job is used.
3. Create a second, **private** repository for your data.
4. Create a [fine-grained key](https://github.com/settings/personal-access-tokens/new) for that private repository only, with **Contents: Read and write**.
5. Open your website, type the name of the private repository, paste the key and choose a passcode.

To add a phone, open **Settings** (the gear) on the first device, press **Copy setup code**, and send it to yourself. On the phone, add the website to the Home Screen, open it from the new icon and choose **I have a setup code**.

## Use it
- **Home** shows your total, what is to do, what is left until your salary, and this month. **+** records spending, a bill or income.
- **Activity** lists every entry. **History** there shows every change, and can undo it.
- **Accounts** shows each account at a cautious, a global and an Egyptian price, and is for buying and selling.
- **Plan** has bills (also as calendar reminders), limits, a forecast, goals, "What if" and zakat.
- **Settings > Download backup** saves a copy. That file is not encrypted.

## Try it and test it
Needs Node 22 or newer. The tests also need Python 3 and Microsoft Edge on Windows.

```bash
curl -s https://raw.githubusercontent.com/Abdelrahman-Sameh/budget-tracker/prices/prices.json -o ../prices.json

# The app with a pretend GitHub: http://localhost:8790/, repository me/data, key test-key
node tests/fake_github.mjs 8790 ../prices.json

# Tests
python -B -m unittest discover tests
node tests/plan.test.mjs ../prices.json
```

| File | Job |
|---|---|
| `index.html`, `app.js`, `theme.js` | Screens, forms and calculations |
| `store.js` | Encryption, saving and syncing |
| `prices.js`, `update_prices.py` | Choosing and collecting prices |
| `sw.js`, `manifest.json` | Opening offline, and the Home Screen icon |
| `tests/` | Tests, and the pretend GitHub |
