# Coach Check — guia de deploy (passo a passo)

Este guia coloca o Coach Check no ar numa URL pública
(`https://alguma-coisa.workers.dev`), usando a conta gratuita da Cloudflare.
Você vai usar o terminal em alguns passos, mas é só copiar e colar os
comandos na ordem. Na primeira vez, reserve uns 15 minutos.

> ⚠️ **Regra de ouro da chave secreta:** a chave secreta do app do Hevy
> (client secret) é como a senha do Coach Check. Ela **nunca** vai no chat,
> nunca vai em print, nunca vai dentro do código. Ela só é colada nos dois
> lugares indicados neste guia: no arquivo `.dev.vars` (só no seu computador,
> para testar local) e no comando `wrangler secret put` (passo 5).

---

## 1) Criar a conta gratuita da Cloudflare

1. Acesse <https://dash.cloudflare.com/sign-up> e crie a conta com seu e-mail.
2. Confirme o e-mail se ele pedir. Não precisa cadastrar cartão para o plano
   gratuito que vamos usar (Workers + KV têm cota grátis de sobra para este
   projeto).

## 2) Instalar o Node e as dependências do projeto

1. Instale o **Node.js LTS** de <https://nodejs.org> (baixe, avance, avance,
   concluir). Se já tiver instalado, pule.
2. Abra o terminal **dentro da pasta `coach-check`** (a pasta que contém
   `public/`, `src/`, `wrangler.toml` etc.):
   - **Windows:** abra a pasta no Explorador de Arquivos, clique na barra de
     endereço, digite `cmd` e aperte Enter.
   - **Mac:** abra o Terminal, digite `cd ` (com espaço), arraste a pasta
     `coach-check` para dentro da janela do Terminal e aperte Enter.
3. Rode:

   ```bash
   npm install
   ```

   Isso baixa o Wrangler (a ferramenta da Cloudflare) e o resto que o
   projeto precisa. Pode demorar um minutinho na primeira vez.

## 3) Conectar o terminal à sua conta Cloudflare

```bash
npx wrangler login
```

Isso abre o navegador pedindo para autorizar o Wrangler na sua conta
Cloudflare. Clique em **Allow / Permitir** e volte ao terminal — deve
aparecer uma mensagem de sucesso.

## 4) Criar o banco de dados (KV) e colar o id na configuração

O Coach Check guarda as sessões e os tokens do Hevy num armazenamento
chamado **KV** da Cloudflare. Crie um:

```bash
npx wrangler kv namespace create COACH_CHECK_KV
```

O comando responde com um bloco parecido com este:

```toml
[[kv_namespaces]]
binding = "COACH_CHECK_KV"
id = "a1b2c3d4e5f6..."   # <- copie este id
```

Agora abra o arquivo **`wrangler.toml`** (na pasta `coach-check`, qualquer
editor de texto serve) e substitua o texto `REPLACE_WITH_KV_NAMESPACE_ID`
pelo id que o comando mostrou. Salve o arquivo.

> Esse id **não** é segredo — pode ficar no arquivo sem problema. O segredo
> de verdade é só a chave do Hevy, do próximo passo.

## 5) Configurar a chave secreta do Hevy

Rode:

```bash
npx wrangler secret put HEVY_CLIENT_SECRET
```

O terminal vai pedir o valor (`Enter a secret value:`). Cole a chave secreta
do app Coach Check que você guardou quando criou o app no Hevy e aperte
Enter. Ela não aparece na tela enquanto cola — é assim mesmo, por segurança.

Pronto: a chave fica guardada na Cloudflare, fora do código. **Não** cole
essa chave em nenhum arquivo do projeto nem mande para ninguém.

## 6) Publicar

```bash
npm run deploy
```

No final, o terminal mostra a URL pública, algo como:

```
https://coach-check.SEU-USUARIO.workers.dev
```

**Anote essa URL** — ela é o endereço do Coach Check e você vai usá-la no
próximo passo. (Se o comando pedir para escolher um subdomínio `workers.dev`
na primeira vez, escolha um nome qualquer e confirme.)

## 7) Apontar o app do Hevy para a URL nova

O Hevy só aceita redirecionar o login para endereços cadastrados no app.
Então:

1. Acesse <https://developers.hevy.com/apps> e abra o app **Coach Check**.
2. Em **Redirect URIs**, clique em **Edit** e adicione exatamente:

   ```
   https://SUA-URL.workers.dev/oauth/callback
   ```

   Trocando `SUA-URL` pela URL do passo 6. Tem que ser **exata**: com
   `https://`, sem barra no final depois de `callback`, sem espaços.
3. Salve.

## 8) Testar de ponta a ponta

1. Abra a URL do passo 6 no navegador. Você deve ver o Coach Check com o
   banner amarelo de **dados de demonstração** — isso já prova que o site
   está no ar.
2. Clique em **Connect Hevy**. Você cai na tela oficial do Hevy pedindo
   autorização (somente leitura). Autorize.
3. Você volta para o Coach Check, agora com banner verde de conectado, seu
   nome de usuário e a **análise dos seus treinos reais**.
4. Teste os botões **Refresh** (atualiza a análise) e **Disconnect**
   (desconecta e volta para o demo). Depois conecte de novo para confirmar
   que o ciclo funciona.
5. Mande a URL para quem for testar (jurados, amigos). Lembre do limite de
   10 contas abaixo.

---

## Problemas comuns

### "redirect_uri mismatch" (ou erro parecido na tela do Hevy)

O endereço cadastrado no app do Hevy não bate **exatamente** com o que o
Coach Check enviou. Confira no passo 7:

- é `https://` (não `http://`);
- o domínio é o mesmo da URL do deploy, letra por letra;
- termina em `/oauth/callback`, **sem** barra extra no final;
- você salvou a alteração no app.

Corrigiu e ainda falha? Espere um minutinho (a alteração pode levar um
tempo para valer) e tente de novo numa aba anônima.

### Erro ao conectar / análise real não carrega, mas o demo funciona

Provavelmente a chave secreta não foi configurada (passo 5 pulado) ou foi
colada com espaço a mais. Confira o que está configurado (isso lista os
**nomes**, nunca os valores):

```bash
npx wrangler secret list
```

Se `HEVY_CLIENT_SECRET` não aparecer, rode o passo 5 de novo e depois
`npm run deploy` outra vez.

### "Limite de contas" / outra pessoa não consegue conectar

Enquanto o app do Hevy estiver em status **Development**, no máximo
**10 contas Hevy** conseguem conectar — é um limite da plataforma do Hevy
para apps ainda não revisados, não é erro seu. Para os testes do Hevy Labs
isso costuma bastar; se precisar de mais, o caminho é pedir a revisão do
app no portal do Hevy.

### Perdi a chave secreta / acho que ela vazou

Sem pânico: dá para gerar uma nova.

1. Acesse <https://developers.hevy.com/apps>, abra o app **Coach Check** e
   use a opção de regenerar o client secret (fica nas configurações do app).
   A chave antiga para de funcionar na hora.
2. Guarde a nova num lugar seguro (gerenciador de senhas é o ideal).
3. Rode de novo o passo 5 com a chave nova:

   ```bash
   npx wrangler secret put HEVY_CLIENT_SECRET
   ```

4. Quem já estava conectado pode precisar clicar em **Disconnect** e
   conectar de novo. Normal.

### Quero ver os erros que acontecem no servidor

```bash
npx wrangler tail
```

Mostra os logs ao vivo enquanto você usa o site. `Ctrl+C` para sair. (Os
logs não mostram a chave secreta.)

---

## E pelo painel da Cloudflare, sem terminal?

Sendo honesto: para **este** projeto, o terminal é o caminho mais curto. O
Coach Check mistura código do servidor + arquivos do site + banco KV, e o
`wrangler.toml` já descreve tudo isso de uma vez — pelo painel
(dash.cloudflare.com → **Workers & Pages**) você teria que montar essas
peças na mão, uma por uma, com mais chance de errar um clique.

Onde o painel **ajuda** depois do deploy:

- **Workers & Pages → coach-check → Settings → Variables and Secrets**:
  conferir/trocar a chave secreta sem terminal, se um dia precisar.
- **Workers & Pages → coach-check → Logs**: ver erros recentes sem rodar o
  `wrangler tail`.

Ou seja: deploy pelo terminal (passos acima), painel só para conferir.

---

## Resumo de bolso

```bash
npm install
npx wrangler login
npx wrangler kv namespace create COACH_CHECK_KV   # colar o id no wrangler.toml
npx wrangler secret put HEVY_CLIENT_SECRET        # colar a chave guardada
npm run deploy                                    # anotar a URL workers.dev
# depois: cadastrar https://SUA-URL/oauth/callback no app do Hevy
```
