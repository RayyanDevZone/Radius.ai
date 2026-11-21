# Testing Radius.ai locally

These test accounts live in the **development** Neon database (the one in
`.env.local`). They aren't real users. Don't reuse these passwords anywhere
else.

## Test logins (already created)

Create or refresh them at any time with `npm run db:seed-test`. It's safe to
re-run: it reuses existing accounts and never deletes anything.

Password for all test accounts: **`Radius@Test123`**

All login details are also in `test-accounts.txt` (git-ignored).

| Business              | User                     | Email (login)                     | Phone (login)     | Stores                          |
| --------------------- | ------------------------ | --------------------------------- | ----------------- | ------------------------------- |
| Mehta Distribution Co | Ravi Mehta (owner)       | `ravi.owner@radius-test.dev`      | `+91 98000 00010` | Andheri Depot, Thane Warehouse  |
| Mehta Distribution Co | Suresh Yadav (employee)  | `suresh.employee@radius-test.dev` | (email only)      | Andheri Depot only (first store) |
| Asha Traders          | Asha Patel (owner)       | `asha.owner@radius-test.dev`   | `+91 98000 00001` | Main Depot, North Warehouse    |
| Bharat Distributors   | Bharat Singh (owner)     | `bharat.owner@radius-test.dev` | `+91 98000 00002` | Central Godown                 |

On `/login`, the "Email / Phone Number" field accepts either form. Spaces and
dashes in the phone number are fine (`+91 98000 00001` = `+919800000001`).

## Test sign-up (not created yet; use it on `/signup`)

| Field         | Value                          |
| ------------- | ------------------------------ |
| Full name     | `Chetan Kumar`                 |
| Email         | `chetan.owner@radius-test.dev` |
| Password      | `Radius@Test123`               |
| Business name | `Chetan Supplies`              |
| Phone number  | `+91 98000 00003`              |

To see the "phone already used" error, sign up with phone `+91 98000 00001`
(Asha's). The account isn't kept, so you can fix the number and submit the
same form again.

## Step-by-step checks

Start the app with `npm run dev` and open http://localhost:3000. Use a private
window (or sign out) between owners.

Dashboard layout: the Radius.ai logo and a menu button are on the left of the
top bar. The green **person icon** on the right opens your account details
(name, email, business, role) and **Sign out**. The left drawer menu (opened
and closed with the menu button) has Dashboard, **Deliveries**, **Payments**
(owners only), **Stock**, **Stores** (store cards), **Products**, **Shops**,
**Vehicles**, and
**Employees** (owners only; lists the business's employees). On each of these,
owners see an "Add …" button on the right of the title and count. It shows "Coming soon"
for now.

1. **Logged-out users can't reach the dashboard.** In a private window, open
   `/dashboard` and then `/dashboard/anything`. Both land on `/login`.
2. **Owner 1, by email.** Sign in as `asha.owner@radius-test.dev`, then
   open **Stores** in the menu. It shows "2 stores" and two cards, Main Depot and North Warehouse. The person icon shows
   business **Asha Traders** and role **Owner**.
3. **Signed-in users skip login.** While signed in, open `/login` and
   `/signup`. Both go straight to `/dashboard`.
4. **Sign out.** Open the person icon and tap **Sign out**. You land on
   `/login`, and opening `/dashboard` again sends you back to `/login`.
5. **Owner 2, by phone.** Sign in with `98000 00002` (with or without +91).
   **Stores** shows only Central Godown, and the person icon shows **Bharat
   Distributors**. Nothing from Asha Traders appears.
6. **Wrong details look the same.** Try a wrong password, an unregistered
   phone (`98111 11111`) and an unknown email. Each shows the same
   "Incorrect email/phone number or password." message.
7. **New owner sign-up.** Sign up with the Chetan details above. You land on
   the dashboard for **Chetan Supplies**, and **Stores** says "No stores yet."
8. **Employee view.** Sign in as `suresh.employee@radius-test.dev`.
   **Stores** shows only Andheri Depot (the store he works in), the person icon shows
   role **Employee**, and there are no "Add …" buttons. Suresh is an older
   email-only account, so he signs in with his email.
9. **Drawer.** On a computer, the menu button collapses and reopens the left
   drawer. On a phone, the drawer starts closed and slides over the page.
10. **Language.** Choose हिन्दी on `/language`. The login, sign-up and
    dashboard text switches to Hindi.
11. **Add an employee (phone login).** As `ravi.owner@radius-test.dev`, open
    **Employees** → **Add employee**: name, phone `98000 00020`, designation
    `Driver`, a password. The card shows the phone and "Driver". Sign out and
    sign in with `98000 00020` + that password: you're an **Employee** of
    Mehta Distribution Co. Adding `98000 00002` (an owner's phone) or the same
    number again shows "already used to sign in".
12. **Import from CSV / Excel.** As `asha.owner@radius-test.dev`, open
    **Products** and tap the upload icon (left of **+**). Tap **Download
    template**, add a few rows in Excel and save as `.xlsx` (or keep `.csv`),
    then **Choose file**. **Match your columns** lists each field with a
    dropdown of the sheet's columns (pre-filled where the names match; rename
    a header, e.g. "Size unit" → "Packing", and pick it by hand). **Continue**
    says "N rows ready" → **Import N**, and the products appear. Put `abc` in a Price cell and choose the file again: it
    lists "Row 3: Enter a valid price…" and nothing is imported. The same
    works on **Shops**, **Vehicles** (a number that already exists is
    reported, nothing is saved) and **Employees** (each row becomes a
    phone + password login; at most 50 per file).
13. **Dashboard, deliveries and payments.** Run `npm run db:seed-demo` once
    (after `npm run db:seed-test`). It gives Mehta Distribution Co about 60
    days of deliveries, payments and stock; it does nothing if that business
    already has deliveries. Sign in as `ravi.owner@radius-test.dev`:
    - **Dashboard** shows overview cards, Today, a 30-day sales chart (hover a
      column; "Show as table" lists the days), top products and shops,
      outstanding payments, shops gone quiet, vehicles, employees and low
      stock. The switch at the top flips between the side-menu store and
      **All stores**.
    - **Deliveries** → **+**: pick a shop, add items (the price fills in from
      the product), assign Suresh. In the row's ⋮ menu, **Out for delivery**,
      then **Mark delivered** with "Payment collected now". The amount shows
      under the total, **Stock** goes down by the quantities, and
      **Payments** lists the payment.
    - **Payments**: shop balances (delivered − paid, overdue after 30 days)
      and **Record payment**. Deleting a shop that has deliveries says it's
      in use.
    - Sign in as Suresh: the home page is **My day**, **Deliveries** lists
      only his deliveries and he can't cancel them, **Payments** isn't in
      the menu, and **Stock** is read-only.
    - A new business (e.g. Chetan) sees **Get your business set up** with
      six steps; it disappears once each has at least one record.
14. **Generate bill (employee, on a phone).** Sign in as Suresh with the
    browser at phone width. The menu is hidden behind the ☰ button, and the
    home page starts with a big **Generate bill** button.
    - **Shop**: search by shop name, owner, phone (e.g. `00110`) or area.
      Tap a shop.
    - **Products**: tap products to add them, then use − / + or type the
      quantity. Prices come from Products and can't be changed. The bottom
      bar shows the total. The phone's Back button goes back one step.
    - **Payment**: choose Cash, Online or Credit. For Cash or Online, pick
      Full or Part (Part asks for the amount paid). Credit asks for an
      optional amount paid now. The balance and the shop's new total due
      update as you type. **Save bill** shows "Bill saved" with the bill #.
    - The bill appears under **My bills**, and stock in the store goes down.
    - **Old balance**: for a shop that owes money, the payment step shows a
      small **+ Old balance** under the bill total. Tap it, type an amount
      (or tap **All ₹…**), and a **New total** (bill + old balance) appears;
      Full / Part / QR amounts and the bottom bar use it. ✕ removes it.
      With part payment, the money goes to the old balance first, then the
      bill. The receipt shows it as "Old balance paid".
    - After **Save bill**, the receipt shows the business, store (address,
      firm no.), bill no., date and time, who billed, the shop, every item
      (qty × rate, size, HSN), the total, paid now and how, on credit,
      previous balance and total due. If the shop still owes money and a
      payment QR is set on Profile, the QR shows with "Scan to pay".
    - **Share bill** opens the phone's share sheet with the receipt **image**
      and the full bill as **text**. Pick WhatsApp: the image is sent with
      the text as its caption. **Send on WhatsApp** opens a chat with the
      shop's number with the text filled in, and **Download image** saves
      `bill-<no>.png`. On a desktop browser that can't share files, Share
      saves the image and shares (or opens WhatsApp with) the text.
    - **Deliveries**: every row has **View bill**. It opens the same receipt
      (with Share / WhatsApp / Download) plus status, scheduled day, vehicle
      and notes. A pending bill says "Not delivered yet" and shows no
      balances; a cancelled one says so. Suresh can open only bills assigned
      to him; another store's bill id in the URL shows "Not found".
15. **Shop ledger (owner).** As Ravi, open **Shops**. The list has a
    **Balance** column; tap a shop name to see its account: balance due,
    total billed and paid, then every bill (with paid / on credit and items)
    and payment, newest first, with the running balance.
16. **Each store has its own data.** As Ravi, pick **Andheri Depot** in the
    side menu and add a product (e.g. "Test Atta"). Switch to **Thane
    Warehouse**: Products, Shops, Vehicles, Employees, Stock, Payments and
    Deliveries all show only Thane's own records, and "Test Atta" isn't
    there. Each list says "In <store>" under the title.
    - An employee added while Thane is picked works in Thane. Signed in, they
      see only Thane in the store menu and only Thane's products, shops,
      stock and bills, and their bills come out of Thane's stock.
    - A business with no store sees "Add a store first" on these pages, with
      no Add / Import buttons, until a store is added on **Stores**.

## Re-testing sign-up with the same details

Once you've signed up as Chetan, that email and phone are taken. To try again,
change the email and phone (e.g. `chetan2.owner@radius-test.dev`,
`+91 98000 00004`).
