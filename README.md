# TIOVAUU_OFFICIAL — versão Cloud

Sistema de marcação online com:
- Página pública para clientes.
- Escolha de serviços e preços em Kz.
- Registo de nome, telefone, localização, data/hora pretendidas e observações.
- Painel ADM protegido por palavra-passe.
- Pedidos guardados em PostgreSQL.
- Atualização automática do painel a cada 10 segundos.
- Ações para ligar ou abrir WhatsApp para o cliente.
- Notificação por email opcional via SMTP.

## Importante sobre chamadas e mensagens
Os pedidos são guardados no servidor e aparecem no painel ADM. O administrador pode telefonar ao cliente pelo botão **Ligar** ou responder por WhatsApp. O site não transforma chamadas da rede móvel em chamadas dentro do painel. Para chamadas VoIP/central telefónica e WhatsApp automático é necessária uma integração externa e credenciais próprias.

## Executar localmente
1. Instala Node.js 20 ou superior e PostgreSQL.
2. Copia `.env.example` para `.env`.
3. Preenche `DATABASE_URL`, `JWT_SECRET` e `ADMIN_PASSWORD`.
4. Define `PGSSL=false` se estiveres a usar PostgreSQL local sem SSL.
5. Executa:
   ```bash
   npm install
   npm start
   ```
6. Abre `http://localhost:3000` para clientes e `http://localhost:3000/admin` para o ADM.

Nunca publiques o ficheiro `.env`, a palavra-passe ou a chave JWT.

## Publicar na Internet (Render + PostgreSQL)
1. Cria uma conta em https://render.com.
2. Cria uma base de dados PostgreSQL no Render ou usa uma PostgreSQL gerida compatível (por exemplo Neon ou Supabase).
3. Cria um serviço **Web Service** a partir deste projeto (depois de colocares a pasta num repositório Git privado no GitHub).
4. Configura:
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Runtime: Node
5. Adiciona as variáveis de ambiente:
   - `DATABASE_URL`: URL de ligação PostgreSQL.
   - `PGSSL`: `true` se o fornecedor exigir SSL.
   - `JWT_SECRET`: uma chave aleatória longa (mínimo 32 caracteres).
   - `ADMIN_PASSWORD`: palavra-passe forte com pelo menos 12 caracteres.
   - `ADMIN_PHONE`: telefone da barbearia em formato internacional, por exemplo `+244...`.
   - `ADMIN_EMAIL`: email da barbearia.
   - `NODE_ENV`: `production`.
   - `PUBLIC_SITE_URL`: URL público criado pelo Render.
6. Faz deploy. O servidor cria as tabelas automaticamente na primeira inicialização.
7. Partilha o endereço público com os clientes. O painel ADM fica em `https://TEU-ENDERECO.onrender.com/admin`.

## Email opcional
Para receber também alertas por email, configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `SMTP_FROM`. Sem SMTP, todos os pedidos continuam disponíveis no painel ADM.

## Segurança e operação
- Usa HTTPS no alojamento.
- Usa palavra-passe exclusiva e forte.
- Não partilhes a rota `/admin` como se fosse o link dos clientes.
- Faz cópias de segurança regulares da base de dados.
- O painel lista os 300 pedidos mais recentes.
- Antes de uso comercial, recomenda-se adicionar recuperação de palavra-passe, gestão de serviços no painel, auditoria e política de privacidade/consentimento.
