# Switching on farm separation

Do these in order, at a quiet time. The app will not open for anyone between steps 3 and 5, so allow about 20 minutes.

1. **Take a backup** of the live database and check it can be opened. Do not go on without one.
2. **Mark yourself as the person who runs FarmWise.** Open the [Firebase Console](https://console.firebase.google.com/project/farmwise-1993), choose Authentication, find your email and copy its User UID. Then choose Firestore Database, start a collection called `platformAdmins`, paste the User UID as the document ID, add one field (`note`, text, `owner`) and save.
3. **Switch on the new lock.** In Firestore Database, open Rules. Copy the old rules somewhere safe first. Replace everything with the contents of [`firestore.rules`](../firestore.rules) and choose Publish.
4. **Merge the pull request** and wait about two minutes for the site to update.
5. **Set up your farm.** Open FarmWise and sign in. Type the farm name, tick only the people you know, and choose Create farm. Keep the page open until it finishes.
6. **Check it.** Look at your invoices, buyers and spray records. Sign in as a driver on another device and check they see deliveries only.

The move copies records and leaves the originals where they are.

## Going back
Undo the merge on GitHub, then publish the old rules you saved in step 3. The original records are still there. Anything added after step 5 is only in the new place, so go back early if at all.

## Later changes
Whenever `firestore.rules` changes, repeat the copying and publishing in step 3. Merging alone does not change the lock.

## Switching on the Sales add-on
1. Publish `firestore.rules` as in step 3 above, then merge.
2. Open Products and fill in the days from transplant to harvest, how much is sold from one plant, and how many days it keeps.
3. Look at Settings, Season. New invoices now follow it, unless a buyer has their own choice inside a product.
4. Open Orders as the person who runs FarmWise and choose Switch on. A farm without the add-on keeps buyers, products, packing slips and invoices.
5. For the buyer portal: Orders, Buyer portal, Portal settings. Tick the products to show, then add a login for each buyer. The buyer gets an email to choose a password.

Good to know:
- Stock worked out by FarmWise reaches the portal when someone who can edit invoices has the app open. Orders from buyers lower it straight away, whether or not anyone has the app open.
- One portal order holds up to 12 products. One buyer login works for one farm.
