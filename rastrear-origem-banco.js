// Script para Descobrir a Origem do Banco de Dados

const path = require('path');
const fs = require('fs');

console.log('\n🔍 ==========================================');
console.log('🔍 RASTREANDO ORIGEM DO BANCO DE DADOS');
console.log('🔍 ==========================================\n');

// ==========================================
// 1. LOCALIZAÇÃO DO BANCO EM USO
// ==========================================

const userDataPath = process.env.APPDATA || 
                     (process.platform === 'darwin' 
                       ? path.join(process.env.HOME, 'Library/Application Support') 
                       : path.join(process.env.HOME, '.config'));

const appDataPath = path.join(userDataPath, 'estudo-biblico-assistido');
const dbInUse = path.join(appDataPath, 'biblia.db');

console.log('📍 Banco EM USO:');
console.log('   Caminho:', dbInUse);
console.log('   Existe?', fs.existsSync(dbInUse) ? '✅ SIM' : '❌ NÃO');

if (fs.existsSync(dbInUse)) {
  const stats = fs.statSync(dbInUse);
  console.log('   Tamanho:', Math.round(stats.size / 1024), 'KB');
  console.log('   Criado em:', stats.birthtime.toLocaleString('pt-BR'));
  console.log('   Modificado em:', stats.mtime.toLocaleString('pt-BR'));
}

console.log('');

// ==========================================
// 2. POSSÍVEIS ORIGENS DO BANCO
// ==========================================

console.log('📦 POSSÍVEIS ORIGENS DO BANCO:\n');

const possiveisOrigens = [
  // Na pasta do projeto (desenvolvimento)
  {
    nome: 'Raiz do Projeto',
    caminho: path.join(process.cwd(), 'biblia.db')
  },
  {
    nome: 'Pasta /database',
    caminho: path.join(process.cwd(), 'database', 'biblia.db')
  },
  {
    nome: 'Pasta /data',
    caminho: path.join(process.cwd(), 'data', 'biblia.db')
  },
  {
    nome: 'Pasta /resources',
    caminho: path.join(process.cwd(), 'resources', 'biblia.db')
  },
  {
    nome: 'Pasta /src/database',
    caminho: path.join(process.cwd(), 'src', 'database', 'biblia.db')
  },
  {
    nome: 'Pasta /assets',
    caminho: path.join(process.cwd(), 'assets', 'biblia.db')
  },
  
  // Empacotado (produção)
  {
    nome: 'Resources (Empacotado)',
    caminho: path.join(process.resourcesPath || '', 'biblia.db')
  },
  {
    nome: 'Resources/app (Empacotado)',
    caminho: path.join(process.resourcesPath || '', 'app', 'biblia.db')
  }
];

let fonteEncontrada = false;

possiveisOrigens.forEach((origem, index) => {
  const existe = fs.existsSync(origem.caminho);
  
  console.log(`${index + 1}. ${origem.nome}`);
  console.log(`   📁 ${origem.caminho}`);
  console.log(`   ${existe ? '✅ EXISTE' : '❌ NÃO EXISTE'}`);
  
  if (existe) {
    const stats = fs.statSync(origem.caminho);
    console.log(`   📊 Tamanho: ${Math.round(stats.size / 1024)} KB`);
    console.log(`   📅 Modificado: ${stats.mtime.toLocaleString('pt-BR')}`);
    fonteEncontrada = true;
  }
  
  console.log('');
});

// ==========================================
// 3. VERIFICAR O CÓDIGO FONTE
// ==========================================

console.log('📝 ==========================================');
console.log('📝 VERIFICANDO CÓDIGO-FONTE');
console.log('📝 ==========================================\n');

const arquivosParaVerificar = [
  'src/main.js',
  'main.js',
  'src/database/db-manager.js',
  'database/db-manager.js'
];

console.log('🔎 Procurando referências ao biblia.db...\n');

arquivosParaVerificar.forEach(arquivo => {
  const caminhoCompleto = path.join(process.cwd(), arquivo);
  
  if (fs.existsSync(caminhoCompleto)) {
    console.log(`📄 Arquivo encontrado: ${arquivo}`);
    
    const conteudo = fs.readFileSync(caminhoCompleto, 'utf8');
    
    // Procurar por linhas que mencionam biblia.db
    const linhas = conteudo.split('\n');
    linhas.forEach((linha, index) => {
      if (linha.includes('biblia.db') || linha.includes('copyFileSync')) {
        console.log(`   Linha ${index + 1}: ${linha.trim()}`);
      }
    });
    
    console.log('');
  }
});

// ==========================================
// 4. RESUMO E DIAGNÓSTICO
// ==========================================

console.log('💡 ==========================================');
console.log('💡 DIAGNÓSTICO');
console.log('💡 ==========================================\n');

if (!fonteEncontrada) {
  console.log('⚠️  NENHUMA FONTE ENCONTRADA!');
  console.log('');
  console.log('Isso significa que o banco pode estar:');
  console.log('1. Em uma pasta não verificada');
  console.log('2. Sendo baixado de um servidor');
  console.log('3. Embutido no executável empacotado');
  console.log('');
  console.log('💡 SOLUÇÃO:');
  console.log('Procure no código por:');
  console.log('- copyFileSync');
  console.log('- biblia.db');
  console.log('- Database initialization');
  console.log('');
} else {
  console.log('✅ FONTE(S) ENCONTRADA(S)!');
  console.log('');
  console.log('📋 PRÓXIMOS PASSOS:');
  console.log('');
  console.log('1. Substitua o banco NA FONTE (pasta do projeto)');
  console.log('2. Delete o banco EM USO:');
  console.log(`   ${dbInUse}`);
  console.log('3. Reinicie o app (ele vai copiar da fonte novamente)');
  console.log('');
  console.log('OU');
  console.log('');
  console.log('1. Substitua diretamente o banco EM USO');
  console.log('2. Reinicie o app');
  console.log('');
}

console.log('💡 ==========================================\n');