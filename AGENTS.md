# Instruções para agentes de IA

- Leia o [README](README.md) antes de alterar o portal ou uma publicação. A tabela identifica o repositório de origem e a rota de cada aplicativo. A seção de hospedagem distingue o que está publicado das migrações pendentes.
- Edite `site/` para mudanças no portal. Faça mudanças de funcionalidade no repositório do aplicativo. Preserve os caminhos públicos, a menos que o trabalho inclua atualizar as referências e testar os endereços existentes.
- Use o fluxo GitHub → VPS da Hostinger → `noriahworks.tech`. O portal sincroniza `main` a cada minuto. A configuração de contêineres é aplicada no Docker Manager separadamente.
- Guarde chaves, tokens e senhas fora do Git. Preserve a visibilidade dos repositórios privados. Publique apenas os arquivos necessários às rotas públicas.
- Antes de substituir um destino externo, confirme que a aplicação funciona na Hostinger, incluindo os recursos e as APIs da rota. Verifique a persistência das partidas do Santa Bruma e confira a revisão publicada.
