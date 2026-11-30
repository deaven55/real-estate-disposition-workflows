# WholeStack deal review

Run these commands from this branch's repository root in your authenticated Codespace.

```sh
npm ci
npx convex dev --once
npm run deal-review
```

Select your intended **development** deployment when Convex prompts. For the tested WholeStack environment, confirm the target is `enduring-mouse-862`. The server listens on `http://127.0.0.1:4173` and uses the operator's Convex CLI session to read and approve deals. Keep the listener private.

The queue displays the latest 100 deals. Approval marks a deal active and retains the first approval timestamp. It does not invoke the distribution workflow or send a buyer message.

In GitHub Codespaces, confirm that port 4173 is **Private** on the Ports tab. Start the server with `WHOLESTACK_PRIVATE_CODESPACE=1 npm run deal-review` and open the forwarded address. It is available while the Codespace and review server are running.

### iPhone SMS test

Create a shortcut named **WholeStack Test SMS**, with a **Send Message** action. Use **Shortcut Input** as the message and set the recipient on your iPhone. Enable **Show When Run** to review before sending. Open the private dashboard in Safari and tap **Open iPhone SMS test**.

This handoff uses Apple Messages and your existing plan. The dashboard sends no SMS by itself and stores no test phone number.
