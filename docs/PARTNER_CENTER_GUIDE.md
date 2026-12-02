# Publishing on AppSource: Partner Center setup, step by step

Checked against Microsoft Learn on 2 Dec 2026. Microsoft changes these flows often, so if a screen differs from this guide, follow the on-screen wording.

Sources:
- Publish Power BI visuals: https://learn.microsoft.com/power-bi/developer/visuals/office-store
- Enroll in Microsoft Marketplace or M365 Copilot: https://learn.microsoft.com/partner-center/account-settings/create-account
- Set up a work account (Entra tenant): https://learn.microsoft.com/partner-center/enroll/create-work-account
- Verification: https://learn.microsoft.com/partner-center/enroll/understand-the-verification-process
- Open an Office (Microsoft 365) developer account: https://learn.microsoft.com/partner-center/marketplace-offers/open-a-developer-account
- Certification (optional): https://learn.microsoft.com/power-bi/developer/visuals/power-bi-custom-visuals-certified
- Marketplace FAQ (fees): https://learn.microsoft.com/partner-center/marketplace-offers/marketplace-faq-publisher-guide

## The short version

- **Cost to Microsoft:** nothing. Enrolling and listing a free visual cost nothing. Microsoft only takes a 3% store fee if you later *sell* a transactable offer.
- **You do need a credit card** when you create the work account (Entra tenant). Microsoft states that adding it causes no charge.
- **This is not a personal-account program.** Partner Center needs a **work account** (Microsoft Entra ID). A personal Outlook, Hotmail, Live or Gmail address can't be used. Enrollment also asks for **business** details, including a *business registration number*, and Microsoft checks them.
- **Verification** covers email, identity, employment and business. It usually takes **3-5 business days**, and can take longer.
- **Review of the visual:** after you submit, Microsoft validates the offer. A new visual shows up on AppSource within hours of approval, and **reaches Power BI Desktop and Service about 10-14 days later**.

## What you have to do yourself

I can't do these steps for you, because they need your identity, legal authority or payment details.

1. **Decide which legal entity publishes the visual.** Partner Center enrolls an organization. A sole proprietor or a registered company both work, as long as verification can confirm it. In South Africa that usually means a company registered with CIPC (cipc.co.za; CIPC charges its own small fee). A sole proprietor will need documents showing the business name and address. *Using your employer's tenant is only an option if your employer agrees to publish under its name.*
2. **Get a business email and a domain.** Verification wants a non-free email address (e.g. `gift@yourbrand.co.za`), and the employment check can ask for domain registration documents. Expect a small yearly domain fee from your registrar. Microsoft charges nothing for this.
3. **Create the work account** (section A below). You'll enter your legal business name and address *exactly* as they appear in official records, plus a credit card.
4. **Accept the agreements** (Microsoft AI Cloud Partner Program Agreement and Office/Publisher agreement). Only you can accept these, because you must have authority to act for the business.
5. **Complete identity verification** with your government ID (SA ID or passport). The name must match the account.
6. **Host three public pages over https:** privacy policy, support page and (optionally) EULA. Drafts are ready in `docs/PRIVACY_POLICY.md` and `docs/SUPPORT_PAGE.md`. GitHub Pages, Google Sites or your own domain all work. Source is at https://github.com/nation633/pr070n-gantt.
7. **Build the sample .pbix** in Power BI Desktop (Windows). Step-by-step instructions are in USER_GUIDE section 6.
8. `pbiviz.json` `supportUrl` and `gitHubUrl` point at the public GitHub repo. The author email is the GitHub noreply address.

## A. Create the work account (Microsoft Entra tenant)

1. Go to Partner Center (https://partner.microsoft.com/dashboard) and choose **Build** (or *Enroll*) > **Next** > **Create a work account** if you don't have one.
2. Before you start, disconnect any VPN, and use the same browser and device throughout.
3. Enter your business email. Choose an **Organization** billing account.
4. Enter the legal business name, address, phone and primary contact (that can be you). Match the official registration exactly, with no abbreviations.
5. Choose a sign-in name and an `onmicrosoft.com` domain, e.g. `gift@pr070n.onmicrosoft.com`, and a strong password. Keep these safe; this is a new account.
6. Add a credit card. Its country has to match the billing country (South Africa). **The country can't be changed later.**
7. Finish, then sign back in to Partner Center with the new work account.

## B. Enroll in Microsoft AI Cloud Partner Program + "Microsoft 365 and Copilot"

The Microsoft 365 and Copilot program used to be called the "Office Store" program. Power BI visuals are published through it.

1. In Partner Center, choose **Build** > **Next** > **Login with work account**.
2. Confirm the company, the country (South Africa), the signed-in account and the tenant.
3. On the program page, choose **Microsoft 365 and Copilot program** > **Next**.
4. Review the legal business and primary contact details. Enter the **business registration number** if you're asked for it.
5. Enter a **Publisher name**. This is the public name on AppSource, e.g. "PR070N". It must be unique.
6. Accept the **Office Publisher Agreement** and the **Microsoft AI Cloud Partner Program Agreement**, then click **Enroll** / **Accept and continue**.
7. Go to **Account settings > Legal info > Verification summary** and complete every check:
   - Email: click the link Microsoft sends. Add microsoft.com as a safe sender and check your spam folder.
   - Identity: upload your ID or passport. The name has to match.
   - Employment: upload domain registration documents if asked.
   - Business: upload registration documents such as a CIPC certificate or business licence.
8. Wait for approval, usually 3-5 business days. Then check **Account settings > Programs** and confirm *Microsoft 365 and Copilot* shows as registered.

If you already have a Partner Center account, go to **Settings > Account settings > Programs** and choose **Microsoft 365 and Copilot > Get started** instead.

## C. Create the Power BI visual offer

1. In Partner Center, go to **Marketplace offers** and open the **Microsoft 365 and Copilot** tab.
2. Choose **+ New offer > Power BI visual**. Enter the offer name "PR070N Gantt" and an internal alias.
3. **Product setup:** leave *Request Power BI certification* unticked for the first release. Certification is quicker to get once the visual is live.
4. **Packages:** upload `release/PR070N_Gantt_1.0.0.0.pbiviz` and the sample `.pbix`.
5. **Listings:**
   - Name: PR070N Gantt.
   - Short and long description: see SUBMISSION_CHECKLIST.
   - Search keywords: Gantt, project, timeline, schedule.
   - Logo: `assets/appsource/logo_300x300.png`.
   - Screenshots: `assets/appsource/screenshot1..5_*.png`.
   - Privacy URL and support URL: must be https.
   - Optional video link.
6. **Availability:** choose the markets and Free.
7. **Legal:** choose the *standard contract* (Microsoft's Power BI visuals contract), or upload your own EULA.
8. **Review and publish.** Add notes for the reviewers, e.g. "Sample report pages 1-4 show every feature; no external connections". Then submit.
9. Track the status in Partner Center. Fix any rejection items and resubmit. **Never change the GUID** (`pr070nGanttA3F9C2D17B4E4E6A9C51D2E8F0B7A615`), and raise the version number for every update.

## D. Optional: Power BI certification (later)

Certification adds the yellow badge, PowerPoint export and email subscriptions. You'll need:

- A source repository containing only this visual, with a branch named `certification` that matches the submitted package. It can be private if you give read access to the reviewer account `pbicvsupport` and provide a dedicated login with 2FA recovery codes.
- Commands that all pass: `npm install`, `pbiviz package`, `npm audit` (no moderate or high findings), and `npm run eslint`. **These already pass here.**
- To request it: Product setup > tick **Request Power BI certification**, then add the repository link and access details in *Notes for certification*.
