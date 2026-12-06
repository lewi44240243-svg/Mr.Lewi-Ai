# Mr.Lewi Personal AI — Updated starter (v2)

ይህ ስሪት የአሁኑን ጥቁር/አረንጓዴ/ቀይ ዲዛይን እና ዋና ባህሪያት ይጠብቃል፣ ግን ሚስጥራዊ ቁልፎችን ከBrowser ወደ Server ያዛውራል።

## በዚህ ፓኬጅ ያሉት
- `public/index.html` — የWebsite መዋቅር
- `public/style.css` — የቀድሞው ዲዛይን የተጠበቀበት CSS
- `public/app.js` — የLogin፣ Chat፣ PDF/Image Upload፣ Sources፣ Memory Backup እና Telegram አሠራር
- `server.js` — የደህንነት Backend፣ Gemini እና Telegram API ጥሪዎች፣ የጋራ Memory Database
- `.env.example` — በServer ላይ የሚቀመጡ ሚስጥራዊ ቁልፎች ምሳሌ

## አስፈላጊ ልዩነት
ይህ ከTrebEdit ብቻ በመክፈት ሙሉ በሙሉ የሚሠራ የStatic HTML ፕሮጀክት አይደለም። Node.js Backend በServer ላይ መሮጥ አለበት። ወደፊት Android App ሲሠራ ተመሳሳይ `/api/login`, `/api/chat`, `/api/history` እና `/api/telegram` መጠቀም ይችላል።

## ማስነሳት
1. በNode.js የሚያስተናግድ የServer አገልግሎት ምረጥ። የሚቀጥል (persistent) disk እና HTTPS ያስፈልጋሉ።
2. ይህን Folder ወደ Server አስገባ።
3. `.env.example` ን `.env` ብለህ ቅዳ።
4. `JWT_SECRET` ን በረጅም የዘፈቀደ ሚስጥር ቀይር። `OWNER_PASSWORD_HASH` ለማግኘት የሚከተለውን አስኪድ፦
   `node -e "import('bcryptjs').then(async b=>console.log(await b.hash('YOUR_STRONG_PASSWORD',12)))"`
5. `GEMINI_API_KEY`፣ `TELEGRAM_BOT_TOKEN` እና `TELEGRAM_CHANNEL` በServer `.env` ውስጥ ብቻ አስገባ። እነዚህን በChat ውስጥ አትላክ።
6. በServer ላይ `npm install` ከዚያ `npm start` አስኪድ።
7. Website URL ክፈት፣ በ`.env` ያስቀመጥከውን username/password ተጠቅመህ ግባ።

## ማስጠንቀቂያዎች
- በዚህ ስሪት የPDF/Image upload ገደብ 18 MB ነው። 180+ ገጽ ያለው ማንኛውም PDF መሰራቱ አይረጋገጥም፤ ትልቅ ሰነዶች የGemini Files API እና የተለየ upload workflow ይፈልጋሉ።
- SQLite ዳታቤዝ የሚቀመጠው `mr-lewi.sqlite` ነው። በhosting ላይ persistent private disk እንዲኖረው አድርግ፤ ephemeral disk ከሆነ ዳታ ሊጠፋ ይችላል።
- ይህ የአንድ ባለቤት (single-owner) Login ነው። የWebsite እና የAndroid App ተመሳሳይ Server ሲጠቀሙ ተመሳሳይ Memory ያገኛሉ።
- በProduction ላይ HTTPS አስፈላጊ ነው። `.env` እና `mr-lewi.sqlite` በpublic web folder ውስጥ አታስቀምጥ።
- Gemini የGoogle Search grounding ሲጠቀም የሚመለሱ የድረ-ገጽ ምንጮች በመልሱ ስር ይታያሉ።

`Hiwua.ttf` ካለህ በ`public/` ውስጥ አስቀምጠው፤ ከሌለ የተለመደ Courier ፎንት ይጠቀማል። `icon.png` ካለህ እሱንም በ`public/` ውስጥ አስቀምጥ።
