Below are detailed instructions for setting up the requested WAF rules on Vercel. These steps are based on Vercel’s documentation and should be carried out from your project’s **Firewall** tab in the dashboard.

------

## 1 Rate‑Limit Authentication Endpoints

Rate limiting protects your login and registration endpoints from brute‑force or abuse. Vercel’s docs suggest creating a custom rule to limit how many requests each source can make to those endpoints.

**Steps:**

1. **Open your project’s Firewall tab:**
   - From the Vercel dashboard, select your project.
   - Click the **Firewall** tab.
2. **Create a new custom rule:**
   - In the upper right, click **Configure** → **+ New Rule**.
   - Give the rule a name such as **“Auth Abuse Prevention”** and a description like **“Limits requests to registration and login endpoints to prevent abuse”**.
3. **Define the “If” conditions:**
   - Add an **If** condition to match your authentication routes. For example:
     - **Field:** *Request Path*
     - **Operator:** *Equals* or *Matches*
     - **Value:** `/login`, `/signup`, `/api/auth/*`, `/api/login`, etc.
   - Use the **AND/OR** operator to include multiple paths.
4. **Configure the action:**
   - Under **Then**, choose **Rate Limit**.
   - Set a limit such as *10 requests per minute per IP* (adjust based on your traffic).
   - Decide what happens when the limit is exceeded (e.g., return a `429 Too Many Requests`, challenge, or deny).
5. **Save and publish:**
   - Click **Save Rule**.
   - Review the changes and click **Publish** to apply them across your deployment.

------

## 2 Block High‑Risk User Agents

Blocking or challenging suspicious user‑agent strings helps stop bots and scanners. Vercel’s knowledge base suggests that denying non‑browser traffic (i.e., user‑agents that are not “Mozilla”) can be effective.

**Steps:**

1. **Create another custom rule** on the Firewall page as above.
2. **Set conditions to match high‑risk user agents:**
   - Add an **If** condition:
     - **Field:** *User Agent*.
     - **Operator:** *Does Not Contain* or *Matches*.
     - **Value:** `Mozilla` (to target non‑browser clients).
   - Optionally, add additional conditions to match known scanning tools:
     - For example, user‑agents containing `curl`, `python-requests`, `sqlmap`, `nikto`, etc.
     - These can be combined using **OR** so any match triggers the rule.
3. **Choose an action:**
   - Under **Then**, select **Challenge** or **Deny** (start with Challenge; move to Deny if you see persistent unwanted traffic).
   - You may optionally set a persistent block duration if on a Pro/Enterprise plan.
4. **Save and publish** your rule.

------

## 3 Enable BotID on Authentication Routes

BotID is Vercel’s invisible CAPTCHA that runs in the browser to detect sophisticated bots. Vercel recommends enabling BotID (Basic or Deep Analysis) via the Firewall rules section.

**Steps:**

1. **Ensure BotID is installed** in your project (for Basic use, the default package is usually already available; for Deep Analysis you may need to be on a Pro/Enterprise plan).
2. **Enable BotID in the Vercel dashboard:**
   - Navigate to your project’s **Firewall** tab.
   - Click **Rules**.
   - Toggle **Vercel BotID** to **Enabled**, selecting either **Basic** or **Deep Analysis** depending on your plan and risk tolerance.
3. **Scope BotID to auth routes (optional but recommended):**
   - In many frameworks (e.g., Next.js), you may annotate specific pages or API routes to require BotID. For instance, in your client code you can initialize the BotID script only on routes such as `/login`, `/signup`, `/checkout`, or `/api/auth/*`. In the server code, verify the BotID result before processing the request.
   - Route‑by‑route configuration for BotID is available for fine‑grained control; see Vercel’s BotID documentation for examples.
4. **Deploy the changes**; BotID will now run on those routes and automatically challenge bots without showing visible CAPTCHAs.

------

### Summary

By creating a **rate‑limiting rule** for authentication endpoints, adding a **custom rule to block high‑risk user agents**, and **enabling BotID** for your auth routes, you can significantly reduce abuse and bot traffic on your site. These steps are performed entirely within the Vercel dashboard and typically do not require code changes, except when scoping BotID to specific routes.