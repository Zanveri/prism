#!/bin/bash
# O que roda depois de o pacote rpm sair. É o do electron-builder, com uma diferença: no rpm, a versão antiga sai DEPOIS de a nova
# entrar, e o modelo dele apagava o que a nova acabara de criar (o comando `prism` e o perfil do AppArmor sumiam a cada atualização).
# O rpm passa em $1 quantas versões do pacote ficam: só a remoção de verdade, com 0, limpa.
[ "$1" = 0 ] || exit 0

if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove prism /opt/Prism/prism
else
    rm -f /usr/bin/prism
fi

profile=/etc/apparmor.d/prism
if [ -f "$profile" ]; then
    if apparmor_status --enabled >/dev/null 2>&1 && hash apparmor_parser 2>/dev/null; then
        apparmor_parser --remove "$profile" || true
    fi
    rm -f "$profile"
fi
