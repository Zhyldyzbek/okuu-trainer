# Окуу тренери

Мугалимдер үчүн информатика, Кыргызстандын тарыхы жана педагогдордун укугу боюнча лекциялар жана тесттер. Катышуучулар GitHub аркылуу кирип, аты-жөнүн катташат. Мугалимдин панелинде окуу белгиси, тест аракеттери, балл жана каталар көрүнөт.

Бул нускада GitHub OAuth кирүүнү, Cloudflare Workers сайтты жана анын серверин, ал эми Cloudflare D1 жыйынтыктарды сактоону камсыздайт. Даяр топтомдо курстун мазмуну жана код бар. Жаңы D1 базасы бош абалда башталат. Мурунку Sites аккаунттарындагы аракеттер мурдагы сайтта калат.

## Жарыялоо

1. Долбоорду өзүңүздүн GitHub репозиторийиңизге жүктөңүз. Node.js 22.13+ орнотулган компьютерде төмөнкү буйруктарды аткарыңыз.

   ```sh
   npm ci
   npx wrangler login
   npx wrangler d1 create okuu-trainer
   ```

2. D1 берген `database_id` маанисин `wrangler.jsonc` файлына коюңуз. Базаны даярдап, сайтты чыгарыңыз. Чыккан HTTPS дарегин сактаңыз.

   ```sh
   npm run db:remote
   npm run deploy
   ```

3. [GitHub'да OAuth колдонмосун түзүңүз](https://github.com/settings/applications/new). **Homepage URL** талаасына сайттын HTTPS дарегин, **Authorization callback URL** талаасына ошол дарекке `/auth/github/callback` кошулган толук URL жазыңыз. Мисалы, сайттын дареги `https://okuu-trainer.example.com` болсо, callback дареги `https://okuu-trainer.example.com/auth/github/callback` болот.

4. Маанилерди Cloudflare Workers'тин Secrets бөлүмүнө же төмөнкү буйруктар аркылуу сактаңыз. `APP_ORIGIN` аягына `/` кошулбаган HTTPS дареги болсун. `GITHUB_CLIENT_ID` жана `GITHUB_CLIENT_SECRET` маанилерин GitHub OAuth колдонмосунан алыңыз. `TRAINER_ADMIN_GITHUB_ID` үчүн бул долбоордун ээсинин GitHub ID мааниси `42117730`.

   ```sh
   npx wrangler secret put APP_ORIGIN
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put TRAINER_ADMIN_GITHUB_ID
   ```

5. Катышуучуларга уруксат берүү үчүн алардын GitHub аккаунттарынын сандык ID'лерин үтүр менен тизмектеп `TRAINER_GITHUB_PARTICIPANTS` маанисине коюңуз. GitHub колдонуучусунун ID'си `https://api.github.com/users/ЛОГИН` дарегиндеги `id` талаасында көрсөтүлөт. Бул тизме бош болсо, мугалим гана кире алат. Андан соң катышуучуларга сайттын шилтемесин бериңиз.

   ```sh
   npx wrangler secret put TRAINER_GITHUB_PARTICIPANTS
   ```

Мугалимдин панели сайттын `/#reports` дарегинде. Катышуучу өз жыйынтыгын «Менин жыйынтыгым» бөлүмүнөн көрөт.

## Жергиликтүү иштетүү

`.dev.vars.example` файлын `.dev.vars` деп көчүрүп, жергиликтүү GitHub OAuth колдонмосунун реквизиттерин кошуңуз. Жергиликтүү OAuth callback дареги `http://localhost:8787/auth/github/callback`.

```sh
npm ci
npm run db:local
npm run dev
```
