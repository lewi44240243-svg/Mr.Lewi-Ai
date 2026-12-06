# Mr.Lewi AI – አዲስ የሙከራ ቅጂ

ይህ ፎልደር ከዋናው ፕሮጀክት የተለየ ቅጂ ነው። ዋናው Render አገልግሎት አልተቀየረም እና አዲሱ ቅጂ አልተደረገም Deploy።

## AI ሞዴል

- Gemini API model: `gemini-3.8-flash`
- `GEMINI_ENABLE_SEARCH=false` በነባሪ ነው። በGemini 3.8 Flash የነፃ እቅድ Google Search grounding አይገኝም። በሚከፈል እቅድ ከተነቃ ብቻ `true` አድርግ።
- የነፃ እቅድ ገደቦች በGoogle AI Studio የፕሮጀክት መለያ ላይ ይመረኮዛሉ።

## ማስኬጃ

- Root directory: `mr-lewi-ai-next`
- Build command: `npm install`
- Start command: `npm start`
- Node.js: 20+

የሚያስፈልጉ የአካባቢ ተለዋዋጮችን በ`.env.example` ውስጥ ተመልከት። እውነተኛ API keys፣ passcodes ወይም Firebase private keys በGitHub ላይ አትጫን።

## Cloud Memory

በነባሪ `FIRESTORE_CHAT_COLLECTION=mrlewi_chat` ነው፤ ይህም ከዋናው አፕ ጋር ተመሳሳይ Cloud Memory ይጠቀማል። ሙከራ ሲደረግ በተለየ ታሪክ ለመስራት `mrlewi_chat_next` እንደ collection ስም መጠቀም ይቻላል።

ይህ ቅጂ በግልጽ ፈቃድ እስኪሰጥ ድረስ ወደ Render አይደረግም Deploy።
