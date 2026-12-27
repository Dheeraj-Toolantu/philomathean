# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Admin dashboard

Open `/admin/login` locally. Administrator accounts must be provisioned in Firebase Authentication and granted the `admin` custom claim by a trusted operator. Public registration is not provided.

The dashboard manages student results shown on the public Results section and PDF past papers for IGCSE, AS & A Level, SAT / ACT, IBDP, and MYP. PDF uploads must be valid PDF files no larger than 25 MB.

## Firebase setup

Copy `.env.example` to `.env.local` when using a separate Firebase web configuration. Never place service-account credentials in Vite environment variables. Configure Authentication, Firestore, Storage, and Functions for the project. Public records are protected by `firestore.rules` and `storage.rules`.

For local service validation, run the Firebase Emulator Suite using the ports defined in `firebase.json`. Review the migration input and take a backup before seeding existing content.

## Provision the first administrator

After authenticating the Firebase CLI or configuring Application Default Credentials, install the Functions dependencies and run the one-time provisioning script from the repository root:

```powershell
cd functions
npm install
$env:ADMIN_EMAIL = "admin@philomathean.in"
$env:ADMIN_PASSWORD = "use-a-strong-password"
node scripts/provision-admin.cjs
```

The script creates or updates the administrator custom claim and seeds the existing student results only when the `results` collection is empty. It does not create placeholder past-paper documents; upload PDFs from the dashboard after signing in. Do not commit the password or service-account credentials.

See [specs/001-admin-content-management/quickstart.md](specs/001-admin-content-management/quickstart.md) for end-to-end validation scenarios.

## Student portal

Students sign up at `/login` with email and password, Google or Facebook and land on `/dashboard`, which has six sections: Overview, My courses, Progress, Exams & attempts, Profile (details and a photo, cropped to a square in the browser) and Subscription.

- **Practice**: `/courses` lists every course. `/courses/<id>` is a course's practice page with Topic Quizzes, a Revision Ladder (by difficulty), Mock Exam Papers, a Prediction Exam and “Build my Exam”. `/quiz` runs a quiz in Study mode (instant feedback) or Exam mode (timed). Courses and topics are defined in `src/student/catalog.js`.
- **Questions (admin panel → Questions)**: pick a course and a topic quiz to add, edit, reorder, hide or delete its questions. You can attach a diagram, mark the correct answer and difficulty (1 Foundation, 2 Exam standard, 3 Challenge), and pick questions for the Prediction Exam. Questions can also be imported from a CSV (there is a downloadable template) or exported. Topic Quizzes, the Revision Ladder (grouped by difficulty), Mock Exam Papers, Prediction Exams and “Build my Exam” are all built from these banks, so a change shows up in every format. A bank that has never been edited uses the built-in starter questions in `src/student/questionBank.js`. Banks are stored in Firestore at `questionBanks/{bankId}`; images go in Storage under `question-images/`.
- **Import from PDF (admin panel → Questions → Import from PDF)**: upload a multiple-choice question paper with selectable text (for example a Cambridge Paper 1), plus the mark scheme PDF or pasted answers (`1 B, 2 C…` or `BCAD…`). The importer runs in the browser with PDF.js:
  - It finds the numbered questions and separates each stem from its options A–D, including options laid out on one line and picture options.
  - Headers, footers and watermarks are ignored.
  - Diagrams, graphs, charts and photos are cropped from the page as images. Diagram labels are kept in the image and removed from the question text.
  - Every question is shown for review: edit the text, options, answer or difficulty, untick any you don't want, or switch a question to "Whole question as image" for layouts the text extraction can't handle. The questions and images are then saved into the selected bank.
  - Scanned PDFs (no text layer) and written-answer papers are detected and flagged, because only multiple-choice questions can be imported.
- **Progress**: every finished quiz is saved to `students/{uid}/attempts`. The dashboard works out questions attempted, accuracy, exams taken, study streak, topic mastery and achievements from these attempts (`src/student/progress.js`).
- **Sharing**: “Share my progress” publishes a read-only card at `/progress/<id>`. It shows no email or phone number, and the student can stop sharing at any time.
- **Plans**: every account starts on Free. Gold unlocks the premium courses, prediction exams and custom papers on premium courses. Students can only *request* Gold. An administrator activates it from the **Students** tab at `/admin`; nobody pays online.
- **Firebase setup**: in Firebase Authentication → Sign-in method, turn on **Email/Password**, **Google** and **Facebook**. Add your website's domain under Authorized domains.
- **Facebook setup**: create an app at [developers.facebook.com](https://developers.facebook.com) and add the **Facebook Login** product. Paste its App ID and App secret into Firebase's Facebook provider. Copy the OAuth redirect URI that Firebase shows (`https://philomathean-a2c93.firebaseapp.com/__/auth/handler`) into Facebook Login → Settings → Valid OAuth Redirect URIs. Switch the app to **Live** mode so students other than the app's admins can sign in.
- **One account per email**: if a student signs in with Facebook using an email that already has an account (password or Google), the login page asks them to log in the original way once. Facebook is then linked to that account, so either method signs them in from then on. Then run `firebase deploy --only firestore:rules,storage` to deploy the updated rules.
- **Note**: practice questions are bundled with the website, so Gold controls access in the app but does not hide question content. To protect paid questions, store them in Firestore behind rules.

## Test papers and practice activities

Both are managed by teachers and administrators at `/teacher`. The files are stored in Firestore in parts (`src/activities/fileParts.js`), so `firestore.rules` decides who can open them.

- **Test papers** (`testPapers`): teachers upload PDFs (up to 20 MB). A paper is visible to teachers only until it is shared; shared papers appear for every student account under Dashboard → My marks.
- **Practice activities** (`activities`): teachers add a file, a subject and a topic. The file is a PDF (up to 20 MB, shown with PDF.js) or one self-contained HTML page (up to 5 MB), such as a game made with Claude. Published activities are public at `/activities` and `/activities/<id>`.
- **Security**: HTML activities run in a sandboxed `<iframe>` without `allow-same-origin`, so an uploaded page can't reach the website, the student's login or Firebase. Never add `allow-same-origin`.
- **Saved progress**: `src/activities/bridge.js` gives each activity working `localStorage` and `window.storage`. For student accounts that data is saved to `activityStates`, and plays, scores and completion to `activityProgress`, which teachers can see. Guests and teachers can play, but nothing is saved.
- **Scores**: an activity reports a score with `window.Philomathean?.score(correct, total)`, or completion with `window.Philomathean?.complete()`. When making a game with Claude, ask it to call this at the end and to keep progress in `localStorage`.

## Phone & tablet app (past papers)

The past papers section for students is an **Android and iOS app only**. It runs on phones and tablets and is not on the website or on desktops:

- The website build (`npm run build` → `dist`) never includes it. The app is built separately (`npm run mobile:build` → `dist-mobile`), and Capacitor packages that build into the native projects in `android/` and `ios/`.
- Inside the app, Chromebooks running the Android app and Macs running the iPad app are refused. The iOS project also turns off "Designed for iPad" on Mac and on Vision Pro. In Play Console, leave ChromeOS devices out of the device catalogue too.

What students get (code in `src/mobile`):

- **No login to browse**: the app opens straight to the papers. Anyone can browse, search and read question papers and mark schemes.
- **Log in only for solutions and downloads**: tapping a **Solution** or a **download** button opens the login screen (email or login ID and password, or create an account). After login the app carries on with what the student tapped. Teacher and admin accounts can browse, but solutions and downloads are for student accounts.
- **Papers**: choose an exam board (IGCSE, AS & A Level, IBDP, MYP, SAT / ACT), then pick from two dropdowns, **Subject** (e.g. Mathematics) and **Code** (e.g. 0607). Picking a subject narrows the Code list. Picking a code alone fills in its subject. Once the choice points to one subject, its papers show on the same screen, with year and "With solutions" filters. The choice is remembered for next time. Search by code or year also works (e.g. `0625/22 2023`). Every paper card has one-tap buttons for its **question paper**, **mark scheme** and **solution**.
- **Viewer**: a built-in PDF reader (PDF.js) with pinch and double-tap zoom. It only draws the pages near the screen, so even 200-page PDFs open quickly. Tabs at the top switch between the question paper, its mark scheme and its solution.
- **Download**: save any document for offline use (the **Saved** tab), or use **Save to phone / share** to send a copy to Files, Google Drive, WhatsApp and so on.
- **Solutions are for Gold members**, just as on the website: the links come from `memberPaperLinks`, which Firestore lets only active Gold students read. Free students can tap **Ask for Gold** in the Account tab, and an admin activates it under Admin → Students.
- **Speed**: the paper list is kept on the device and opens instantly, then refreshes in the background. Recently opened PDFs are cached, and PDFs are downloaded by the phone itself (no bucket CORS needed).

No Firestore or Storage rule changes are needed.

### iPhone & iPad with Expo (no Mac needed)

`expo-app/` is a small Expo app that shows the same past-papers app in a WebView and does the native work for it
(downloading PDFs into the app's storage, reading them back, the share sheet) over a bridge (`src/mobile/expoBridge.js`).
The app itself is served by Firebase Hosting at `/app/` (`npm run build` builds it into `dist/app`); opened in an ordinary
browser that page only says "Available on phones and tablets only".

- **Expo Go (free, no Apple account):** the app is the Expo project `@dh90vishwa/philomathean-papers`. On the iPhone or
  iPad install **Expo Go**, sign in as dh90vishwa and open
  `exp://u.expo.dev/6510695b-cc35-4701-9086-fbd96eedd0e4?runtime-version=1.0.0&channel-name=preview` (it always opens
  the latest update). Changes to `src/mobile` need no Expo publish: they reach the app when the website deploys. To
  publish a change to `expo-app/`, add the repository secret `EXPO_TOKEN` (expo.dev → Account settings → Access
  tokens) for the **Expo app** workflow, or run `cd expo-app && CI=1 npx eas-cli update --branch preview --environment preview`.
- **Locally:** `cd expo-app && npm install && npx expo start`, then scan the QR code with the iPhone's camera.
- **A real installable app / App Store:** `cd expo-app && npx eas-cli build -p ios --profile preview` (needs a paid
  Apple Developer account). Phone notifications are not wired up in the Expo app yet.

### Develop

Capacitor's command-line tools need **Node 24+**.

```bash
npm run mobile:dev        # the app in a browser at http://localhost:5173 (use the browser's phone/tablet device mode)
npm run mobile:sync       # build the app and copy it into android/ and ios/
npm run android:open      # open in Android Studio → Run on a phone, tablet or emulator
npm run ios:open          # open in Xcode (on a Mac) → Run on an iPhone, iPad or simulator
```

In the browser preview, PDFs only open if the Storage bucket allows CORS from localhost. On a real device they always open.

### Build and publish

- **GitHub Actions → "Mobile apps"** runs on every change to the app. It produces:
  - a debug **APK** you can install on any Android phone or tablet for testing. It is also attached to the **"Past Papers app (test build)"** pre-release under Releases, as a direct download link that is replaced on every run;
  - an iOS Simulator build, which confirms the iOS app compiles.
- **Google Play**: create an upload keystore once:

  ```bash
  keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
  ```

  Then add it as repository secrets: `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. The workflow then also builds a signed release APK and the `.aab` to upload to Play Console. The application ID is `in.philomathean.pastpapers`.
- **App Store**: on a Mac, run `npm run mobile:sync && npm run ios:open`, choose your Apple Developer team under *Signing & Capabilities*, then go to *Product → Archive → Distribute App* (TestFlight / App Store). The bundle ID is `in.philomathean.pastpapers`. In App Store Connect, untick Mac and Vision Pro availability.
- **Icons and splash screens** come from `assets/`. To regenerate them, run `npx @capacitor/assets generate`.

### Announcements & notifications

Admins can send **announcements, updates and offers / ads** to the app from **Admin → App announcements**:

- **Writing one:** choose its type, a title, the message, and optionally a picture and a button with a link (for example "Enrol now" → WhatsApp). Then pick who sees it: **everyone**, **free students & visitors**, or **Gold members**.
- **Delivery options:**
  - **Show in the app**: it appears in the app's **Updates** inbox (the bell on the Papers screen, with an unread count). Untick it to keep a draft.
  - **Pop up when the app opens**: for important news. Each student sees the pop-up once.
  - **Send a phone notification**: reaches phones and tablets that allowed notifications, even when the app is closed. Tapping the notification opens the announcement.
  - **Show until**: the announcement disappears from the app after that day.
- **Results:** the list shows each announcement's status and how many devices its notification reached.

The inbox and pop-ups work as soon as the new Firestore and Storage rules and the index are deployed. The website deploy on `main` deploys them, and so does the "Deploy Cloud Functions" workflow.

**Phone notifications need four one-time steps:**

1. **Firebase console → Project settings → Your apps:**
   - add an **Android** app with package `in.philomathean.pastpapers` and download `google-services.json`;
   - add an **iOS** app with bundle ID `in.philomathean.pastpapers` and download `GoogleService-Info.plist`.

   Either commit them as `android/app/google-services.json` and `ios/App/App/GoogleService-Info.plist`, or paste their contents into the repository secrets `GOOGLE_SERVICES_JSON` and `GOOGLE_SERVICE_INFO_PLIST`. Without them, the apps still build and work, just without phone notifications.
2. **iOS only:**
   - In the Apple Developer account, create an **APNs key** (.p8). Upload it in Firebase console → Project settings → **Cloud Messaging** → Apple app configuration.
   - In Xcode, the app's *Signing & Capabilities* must include **Push Notifications**. The project already has the entitlement.
3. **Deploy the `sendAnnouncementPush` Cloud Function:** run **Actions → Deploy Cloud Functions**, or `firebase deploy --only functions`. Cloud Functions need the Firebase **Blaze** plan. The deploy also needs the `FIREBASE_SERVICE_ACCOUNT` service account to have the Cloud Functions Admin, Service Account User and Artifact Registry Administrator roles.
4. **Rebuild the apps.** On first launch, the app asks once for permission to send notifications.

Data: announcements are stored in `announcements/{id}` (published ones are public), pictures in Storage under `announcement-images/`, and registered phones in `pushDevices/{token}` (only admins can read them). Tokens of uninstalled apps are removed automatically when a send fails for them.
