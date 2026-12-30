# Tier List

Site de tier list com contas, envio entre usuários, versões, perfil, download em PNG e música.
HTML, CSS e JavaScript puros, com Supabase (login, banco e fotos).

## Arquivos
- `index.html`, `style.css`, `app.js`: o site
- `musica.js`, `musicas/`: animação de entrada, configurações e as 6 faixas
- `schema.sql`: tabelas e regras de acesso (rodar uma vez no Supabase)
- `config.js`: URL e chave anon/publishable do Supabase (nunca a service_role)

## Falta para terminar
1. Criar o projeto no Supabase e rodar `schema.sql`.
2. Preencher `config.js`.
3. Publicar na Vercel (site estático, sem build).
4. No Supabase, em Authentication: colocar o endereço do site em Site URL e desligar "Confirm email" (ou configurar um SMTP próprio).
5. Testar com duas contas: cadastro, envio, versões e música.
