# Noriahworks

Portal institucional em [noriahworks.tech](https://noriahworks.tech), com páginas para Santa Bruma, Engenharia Livre e Radar de IFs.

## Publicação

Edite os arquivos em `site/` e envie as alterações à branch `main`. A VPS da Hostinger consulta essa branch a cada minuto e passa a servir a nova versão após concluir a sincronização. Os aplicativos acessados pelos botões de cada página têm suas próprias hospedagens.

O Caddy serve o portal e renova os certificados HTTPS. A configuração da VPS está em `compose.yaml`. Mudanças nesse arquivo precisam ser aplicadas no Docker Manager da Hostinger.
