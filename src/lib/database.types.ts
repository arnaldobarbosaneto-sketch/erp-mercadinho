// Tipos do banco (gerados pelo Supabase a partir de db/schema.sql). Atualize se o schema mudar.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: { PostgrestVersion: '17.1' };
  public: {
    Tables: {
      caixa_movimentos: {
        Row: { caixa_id: string; criado_em: string; id: string; motivo: string | null; tipo: string; user_id: string; valor: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      caixas: {
        Row: {
          aberto_em: string;
          fechado_em: string | null;
          id: string;
          loja_id: string;
          observacao: string | null;
          user_id: string;
          valor_abertura: number;
          valor_contado: number | null;
          valor_esperado: number | null;
          operador_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      clientes: {
        Row: {
          ativo: boolean;
          criado_em: string;
          id: string;
          limite_fiado: number | null;
          nome: string;
          observacao: string | null;
          telefone: string | null;
          user_id: string;
          convenio: boolean;
          tabela_id: string | null;
          nascimento: string | null;
          aceita_mensagens: boolean;
        };
        Insert: {
          ativo?: boolean;
          convenio?: boolean;
          tabela_id?: string | null;
          nascimento?: string | null;
          aceita_mensagens?: boolean;
          id?: string;
          limite_fiado?: number | null;
          nome: string;
          observacao?: string | null;
          telefone?: string | null;
        };
        Update: {
          ativo?: boolean;
          convenio?: boolean;
          tabela_id?: string | null;
          nascimento?: string | null;
          aceita_mensagens?: boolean;
          limite_fiado?: number | null;
          nome?: string;
          observacao?: string | null;
          telefone?: string | null;
        };
        Relationships: [];
      };
      fiado_lancamentos: {
        Row: {
          caixa_id: string | null;
          cliente_id: string;
          criado_em: string;
          forma_pagamento: string | null;
          id: string;
          loja_id: string;
          observacao: string | null;
          tipo: string;
          user_id: string;
          valor: number;
          venda_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: 'fiado_lancamentos_venda_id_fkey'; columns: ['venda_id']; isOneToOne: false; referencedRelation: 'vendas'; referencedColumns: ['id'] },
        ];
      };
      produtos: {
        Row: {
          ativo: boolean;
          categoria: string | null;
          codigo_barras: string | null;
          criado_em: string;
          id: string;
          nome: string;
          preco_custo: number;
          preco_venda: number;
          unidade: string;
          user_id: string;
          atalho: boolean;
          localizacao: string | null;
          grupo: string | null;
          foto_url: string | null;
          ncm: string | null;
          cest: string | null;
          cfop: string;
          csosn: string;
          origem: number;
        };
        Insert: {
          ativo?: boolean;
          categoria?: string | null;
          codigo_barras?: string | null;
          id?: string;
          nome: string;
          preco_custo?: number;
          preco_venda: number;
          unidade?: string;
          atalho?: boolean;
          localizacao?: string | null;
          grupo?: string | null;
          foto_url?: string | null;
          ncm?: string | null;
          cest?: string | null;
          cfop?: string;
          csosn?: string;
          origem?: number;
        };
        Update: {
          ativo?: boolean;
          categoria?: string | null;
          codigo_barras?: string | null;
          nome?: string;
          preco_custo?: number;
          preco_venda?: number;
          unidade?: string;
          atalho?: boolean;
          localizacao?: string | null;
          grupo?: string | null;
          foto_url?: string | null;
          ncm?: string | null;
          cest?: string | null;
          cfop?: string;
          csosn?: string;
          origem?: number;
        };
        Relationships: [];
      };
      venda_itens: {
        Row: {
          custo_unitario: number;
          descricao: string;
          id: string;
          preco_unitario: number;
          produto_id: string;
          promocao_id: string | null;
          quantidade: number;
          total: number;
          user_id: string;
          venda_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'venda_itens_venda_id_fkey';
            columns: ['venda_id'];
            isOneToOne: false;
            referencedRelation: 'vendas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'venda_itens_produto_id_fkey';
            columns: ['produto_id'];
            isOneToOne: false;
            referencedRelation: 'produtos';
            referencedColumns: ['id'];
          },
        ];
      };
      vendas: {
        Row: {
          caixa_id: string;
          cancelada_em: string | null;
          cliente_id: string | null;
          criado_em: string;
          desconto: number;
          forma_pagamento: string;
          id: string;
          loja_id: string;
          subtotal: number;
          total: number;
          troco: number;
          user_id: string;
          valor_recebido: number | null;
          comprador: string | null;
          vendedor_id: string | null;
          chave: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'vendas_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'vendas_loja_id_fkey';
            columns: ['loja_id'];
            isOneToOne: false;
            referencedRelation: 'lojas';
            referencedColumns: ['id'];
          },
        ];
      };
      lojas: {
        Row: { id: string; user_id: string; nome: string; ativo: boolean; criado_em: string; balanca_digitos: number; balanca_valor: string; pix_chave: string | null; pix_nome: string | null; pix_cidade: string | null; taxa_debito: number; taxa_credito: number; taxa_pix: number; vitrine: boolean; whatsapp: string | null; endereco: string | null; desconto_caixa: number; cnpj: string | null; ie: string | null; razao_social: string | null; logradouro: string | null; numero_endereco: string | null; bairro: string | null; municipio: string | null; cod_municipio: string | null; uf: string; cep: string | null; fone: string | null; crt: number };
        Insert: { id?: string; nome: string; ativo?: boolean; balanca_digitos?: number; balanca_valor?: string; pix_chave?: string | null; pix_nome?: string | null; pix_cidade?: string | null; taxa_debito?: number; taxa_credito?: number; taxa_pix?: number; vitrine?: boolean; whatsapp?: string | null; endereco?: string | null; desconto_caixa?: number; cnpj?: string | null; ie?: string | null; razao_social?: string | null; logradouro?: string | null; numero_endereco?: string | null; bairro?: string | null; municipio?: string | null; cod_municipio?: string | null; uf?: string; cep?: string | null; fone?: string | null; crt?: number };
        Update: { nome?: string; ativo?: boolean; balanca_digitos?: number; balanca_valor?: string; pix_chave?: string | null; pix_nome?: string | null; pix_cidade?: string | null; taxa_debito?: number; taxa_credito?: number; taxa_pix?: number; vitrine?: boolean; whatsapp?: string | null; endereco?: string | null; desconto_caixa?: number; cnpj?: string | null; ie?: string | null; razao_social?: string | null; logradouro?: string | null; numero_endereco?: string | null; bairro?: string | null; municipio?: string | null; cod_municipio?: string | null; uf?: string; cep?: string | null; fone?: string | null; crt?: number };
        Relationships: [];
      };
      estoques: {
        Row: { produto_id: string; loja_id: string; user_id: string; quantidade: number; minimo: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      estoque_movimentos: {
        Row: {
          id: string;
          user_id: string;
          produto_id: string;
          loja_id: string;
          tipo: string;
          quantidade: number;
          custo_unitario: number | null;
          venda_id: string | null;
          entrada_id: string | null;
          motivo: string | null;
          criado_em: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      venda_pagamentos: {
        Row: { id: string; user_id: string; venda_id: string; forma: string; valor: number };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'venda_pagamentos_venda_id_fkey';
            columns: ['venda_id'];
            isOneToOne: false;
            referencedRelation: 'vendas';
            referencedColumns: ['id'];
          },
        ];
      };
      promocoes: {
        Row: {
          id: string;
          user_id: string;
          produto_id: string;
          tipo: string;
          preco: number | null;
          a_partir_de: number;
          leve: number | null;
          pague: number | null;
          inicio: string;
          fim: string | null;
          ativo: boolean;
          criado_em: string;
        };
        Insert: {
          produto_id: string;
          tipo: string;
          preco?: number | null;
          a_partir_de?: number;
          leve?: number | null;
          pague?: number | null;
          inicio?: string;
          fim?: string | null;
          ativo?: boolean;
        };
        Update: {
          produto_id?: string;
          tipo?: string;
          preco?: number | null;
          a_partir_de?: number;
          leve?: number | null;
          pague?: number | null;
          inicio?: string;
          fim?: string | null;
          ativo?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'promocoes_produto_id_fkey';
            columns: ['produto_id'];
            isOneToOne: false;
            referencedRelation: 'produtos';
            referencedColumns: ['id'];
          },
        ];
      };
      devolucoes: {
        Row: {
          id: string;
          user_id: string;
          venda_id: string;
          loja_id: string;
          caixa_id: string | null;
          forma: string;
          valor: number;
          custo: number;
          motivo: string | null;
          criado_em: string;
          venda_troca_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'devolucoes_venda_id_fkey';
            columns: ['venda_id'];
            isOneToOne: false;
            referencedRelation: 'vendas';
            referencedColumns: ['id'];
          },
        ];
      };
      devolucao_itens: {
        Row: { id: string; user_id: string; devolucao_id: string; venda_item_id: string; quantidade: number; valor: number; custo: number };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'devolucao_itens_venda_item_id_fkey';
            columns: ['venda_item_id'];
            isOneToOne: false;
            referencedRelation: 'venda_itens';
            referencedColumns: ['id'];
          },
        ];
      };
      fornecedores: {
        Row: {
          id: string;
          user_id: string;
          nome: string;
          documento: string | null;
          telefone: string | null;
          contato: string | null;
          observacao: string | null;
          ativo: boolean;
          criado_em: string;
        };
        Insert: {
          id?: string;
          nome: string;
          documento?: string | null;
          telefone?: string | null;
          contato?: string | null;
          observacao?: string | null;
          ativo?: boolean;
        };
        Update: {
          nome?: string;
          documento?: string | null;
          telefone?: string | null;
          contato?: string | null;
          observacao?: string | null;
          ativo?: boolean;
        };
        Relationships: [];
      };
      entradas: {
        Row: {
          id: string;
          user_id: string;
          loja_id: string;
          fornecedor_id: string | null;
          numero_nota: string | null;
          data: string;
          total: number;
          observacao: string | null;
          criado_em: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'entradas_fornecedor_id_fkey';
            columns: ['fornecedor_id'];
            isOneToOne: false;
            referencedRelation: 'fornecedores';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'entradas_loja_id_fkey';
            columns: ['loja_id'];
            isOneToOne: false;
            referencedRelation: 'lojas';
            referencedColumns: ['id'];
          },
        ];
      };
      contas: {
        Row: {
          id: string;
          user_id: string;
          loja_id: string;
          tipo: string;
          descricao: string;
          categoria: string;
          valor: number;
          vencimento: string;
          parcela: number | null;
          parcelas: number | null;
          pago_em: string | null;
          valor_pago: number | null;
          forma_pagamento: string | null;
          caixa_movimento_id: string | null;
          fornecedor_id: string | null;
          entrada_id: string | null;
          observacao: string | null;
          criado_em: string;
        };
        Insert: never;
        Update: { descricao?: string; categoria?: string; valor?: number; vencimento?: string; observacao?: string | null };
        Relationships: [
          {
            foreignKeyName: 'contas_fornecedor_id_fkey';
            columns: ['fornecedor_id'];
            isOneToOne: false;
            referencedRelation: 'fornecedores';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contas_loja_id_fkey';
            columns: ['loja_id'];
            isOneToOne: false;
            referencedRelation: 'lojas';
            referencedColumns: ['id'];
          },
        ];
      };
      entrada_itens: {
        Row: {
          id: string;
          user_id: string;
          entrada_id: string;
          produto_id: string;
          quantidade: number;
          custo_unitario: number;
          total: number;
          validade: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'entrada_itens_produto_id_fkey';
            columns: ['produto_id'];
            isOneToOne: false;
            referencedRelation: 'produtos';
            referencedColumns: ['id'];
          },
        ];
      };
      kit_itens: {
        Row: { kit_id: string; produto_id: string; user_id: string; quantidade: number };
        Insert: { kit_id: string; produto_id: string; quantidade: number };
        Update: Partial<{ kit_id: string; produto_id: string; quantidade: number }>;
        Relationships: [
          { foreignKeyName: 'kit_itens_produto_id_fkey'; columns: ['produto_id']; isOneToOne: false; referencedRelation: 'produtos'; referencedColumns: ['id'] },
        ];
      };
      autorizados: {
        Row: { id: string; user_id: string; cliente_id: string; nome: string };
        Insert: { cliente_id: string; nome: string };
        Update: Partial<{ cliente_id: string; nome: string }>;
        Relationships: [
        ];
      };
      rancho_itens: {
        Row: { cliente_id: string; produto_id: string; user_id: string; quantidade: number };
        Insert: { cliente_id: string; produto_id: string; quantidade: number };
        Update: Partial<{ cliente_id: string; produto_id: string; quantidade: number }>;
        Relationships: [
          { foreignKeyName: 'rancho_itens_produto_id_fkey'; columns: ['produto_id']; isOneToOne: false; referencedRelation: 'produtos'; referencedColumns: ['id'] },
        ];
      };
      avisos: {
        Row: { id: string; user_id: string; cliente_id: string; produto_id: string; criado_em: string; avisado_em: string | null };
        Insert: { cliente_id: string; produto_id: string; avisado_em?: string | null };
        Update: Partial<{ cliente_id: string; produto_id: string; avisado_em?: string | null }>;
        Relationships: [
          { foreignKeyName: 'avisos_produto_id_fkey'; columns: ['produto_id']; isOneToOne: false; referencedRelation: 'produtos'; referencedColumns: ['id'] },
        ];
      };
      checklist_itens: {
        Row: { id: string; user_id: string; loja_id: string; momento: string; texto: string; ordem: number; ativo: boolean };
        Insert: { loja_id: string; momento?: string; texto: string; ordem?: number; ativo?: boolean };
        Update: { momento?: string; texto?: string; ordem?: number; ativo?: boolean };
        Relationships: [];
      };
      checklist_feitos: {
        Row: { item_id: string; dia: string; user_id: string; feito_em: string };
        Insert: { item_id: string; dia: string };
        Update: never;
        Relationships: [];
      };
      contas_fixas: {
        Row: { id: string; user_id: string; loja_id: string; tipo: string; descricao: string; categoria: string; valor: number; dia: number; fornecedor_id: string | null; ativo: boolean; proximo: string; criado_em: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      tabelas_preco: {
        Row: { id: string; user_id: string; nome: string; desconto: number; criado_em: string };
        Insert: { nome: string; desconto?: number };
        Update: { nome?: string; desconto?: number };
        Relationships: [];
      };
      tabela_preco_itens: {
        Row: { tabela_id: string; produto_id: string; user_id: string; preco: number };
        Insert: { tabela_id: string; produto_id: string; preco: number };
        Update: { preco?: number };
        Relationships: [];
      };
      avaliacoes: {
        Row: { id: string; user_id: string; loja_id: string; venda_id: string | null; cliente_id: string | null; nota: number | null; comentario: string | null; criado_em: string; respondida_em: string | null };
        Insert: { loja_id: string; venda_id?: string | null; cliente_id?: string | null };
        Update: never;
        Relationships: [{ foreignKeyName: 'avaliacoes_cliente_id_fkey'; columns: ['cliente_id']; isOneToOne: false; referencedRelation: 'clientes'; referencedColumns: ['id'] }];
      };
      equipe: {
        Row: { usuario_id: string; dono_id: string; nome: string; papel: string; ativo: boolean; criado_em: string };
        Insert: never;
        Update: { nome?: string; ativo?: boolean };
        Relationships: [];
      };
      convites: {
        Row: { codigo: string; dono_id: string; nome: string; criado_em: string; usado_em: string | null; usado_por: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      auditoria: {
        Row: { id: number; dono_id: string; usuario_id: string | null; quem: string; loja_id: string | null; acao: string; detalhe: Json; criado_em: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      extrato: {
        Row: { id: string; user_id: string; fitid: string; data: string; valor: number; descricao: string | null; conta_id: string | null; ignorado: boolean; criado_em: string };
        Insert: { fitid: string; data: string; valor: number; descricao?: string | null; conta_id?: string | null; ignorado?: boolean };
        Update: { conta_id?: string | null; ignorado?: boolean };
        Relationships: [];
      };
      embalagens: {
        Row: { user_id: string; codigo_barras: string; produto_id: string; fator: number; descricao: string | null };
        Insert: { codigo_barras: string; produto_id: string; fator: number; descricao?: string | null };
        Update: { codigo_barras?: string; produto_id?: string; fator?: number; descricao?: string | null };
        Relationships: [];
      };
    };
    Views: {
      vw_estoque: {
        Row: {
          produto_id: string;
          loja_id: string;
          loja: string;
          nome: string;
          codigo_barras: string | null;
          categoria: string | null;
          unidade: string;
          preco_custo: number;
          preco_venda: number;
          ativo: boolean;
          quantidade: number;
          minimo: number;
          atalho: boolean;
          localizacao: string | null;
          grupo: string | null;
          foto_url: string | null;
        };
        Relationships: [];
      };
      vw_fiado_saldos: {
        Row: {
          ativo: boolean | null;
          cliente_id: string | null;
          limite_fiado: number | null;
          nome: string | null;
          saldo: number | null;
          telefone: string | null;
          ultima_compra: string | null;
          ultimo_pagamento: string | null;
          convenio: boolean | null;
          ultima_venda: string | null;
          tabela_id: string | null;
          };
        Relationships: [];
      };
      vw_custos: {
        Row: { produto_id: string; loja_id: string; data: string; fornecedor: string | null; quantidade: number; custo_unitario: number };
        Relationships: [];
      };
      vw_vencendo: {
        Row: { produto_id: string; loja_id: string; nome: string; preco_venda: number; unidade: string; validade: string; quantidade: number };
        Relationships: [];
      };
      vw_avisos_prontos: {
        Row: { id: string; cliente_id: string; cliente: string; telefone: string | null; produto_id: string; produto: string; criado_em: string };
        Relationships: [];
      };
    };
    Functions: {
      abrir_caixa: { Args: { p_loja_id: string; p_valor_abertura: number }; Returns: string };
      cancelar_venda: { Args: { p_venda_id: string }; Returns: undefined };
      fechar_caixa: { Args: { p_loja_id: string; p_observacao?: string; p_valor_contado: number }; Returns: Json };
      finalizar_venda: {
        Args: { p_loja_id: string; p_itens: Json; p_pagamentos: Json; p_desconto?: number; p_cliente_id?: string; p_comprador?: string };
        Returns: string;
      };
      trocar: {
        Args: {
          p_loja_id: string;
          p_venda_id: string;
          p_devolver: Json;
          p_itens: Json;
          p_pagamentos: Json;
          p_desconto?: number;
          p_cliente_id?: string;
          p_comprador?: string;
          p_motivo?: string;
        };
        Returns: string;
      };
      registrar_perda: { Args: { p_loja_id: string; p_produto_id: string; p_quantidade: number; p_motivo: string }; Returns: undefined };
      devolver_ao_fornecedor: {
        Args: { p_loja_id: string; p_produto_id: string; p_quantidade: number; p_fornecedor_id: string; p_motivo?: string; p_credito?: boolean };
        Returns: undefined;
      };
      salvar_conta_fixa: {
        Args: { p_id: string | null; p_loja_id: string; p_tipo: string; p_descricao: string; p_categoria: string; p_valor: number; p_dia: number; p_fornecedor_id?: string | null; p_ativo?: boolean };
        Returns: string;
      };
      gerar_contas_fixas: { Args: Record<string, never>; Returns: number };
      avaliacao_publica: { Args: { p_id: string }; Returns: Json };
      avaliar: { Args: { p_id: string; p_nota: number; p_comentario?: string }; Returns: undefined };
      criar_convite: { Args: { p_nome: string }; Returns: string };
      entrar_equipe: { Args: { p_codigo: string }; Returns: Json };
      meu_acesso: { Args: Record<string, never>; Returns: Json };
      finalizar_venda_chave: {
        Args: {
          p_chave: string; p_quando: string; p_offline: boolean; p_loja_id: string; p_itens: Json; p_pagamentos: Json;
          p_desconto?: number; p_cliente_id?: string; p_comprador?: string;
        };
        Returns: string;
      };
      vitrine: { Args: { p_loja_id: string }; Returns: Json };
      reajustar_precos: { Args: { p_produtos: string[]; p_modo: string; p_valor: number; p_final99?: boolean }; Returns: number };
      relatorio: { Args: { p_tipo: string; p_loja_id?: string; p_inicio?: string; p_fim?: string }; Returns: Json };
      sugestao_compra: { Args: { p_loja_id: string; p_dias?: number }; Returns: Json };
      ficha_cliente: { Args: { p_cliente_id: string }; Returns: Json };
      importar_produtos: { Args: { p_loja_id: string; p_linhas: Json }; Returns: Json };
      importar_clientes: { Args: { p_loja_id: string; p_linhas: Json }; Returns: Json };
      devolver_itens: {
        Args: { p_loja_id: string; p_venda_id: string; p_itens: Json; p_forma: string; p_motivo?: string };
        Returns: string;
      };
      movimentar_caixa: { Args: { p_loja_id: string; p_motivo?: string; p_tipo: string; p_valor: number }; Returns: string };
      painel: { Args: { p_fim: string; p_inicio: string; p_loja_id?: string }; Returns: Json };
      receber_fiado: {
        Args: { p_loja_id: string; p_cliente_id: string; p_forma_pagamento: string; p_observacao?: string; p_valor: number };
        Returns: string;
      };
      resumo_caixa: { Args: { p_loja_id: string }; Returns: Json };
      registrar_entrada: {
        Args: { p_loja_id: string; p_itens: Json; p_fornecedor_id?: string; p_numero_nota?: string; p_data?: string; p_observacao?: string };
        Returns: string;
      };
      ajustar_estoque: { Args: { p_loja_id: string; p_produto_id: string; p_quantidade_contada: number; p_motivo?: string }; Returns: number };
      transferir_estoque: {
        Args: { p_origem: string; p_destino: string; p_produto_id: string; p_quantidade: number; p_motivo?: string };
        Returns: undefined;
      };
      definir_estoque_minimo: { Args: { p_loja_id: string; p_produto_id: string; p_minimo: number }; Returns: undefined };
      lancar_contas: {
        Args: {
          p_loja_id: string;
          p_tipo: string;
          p_descricao: string;
          p_valor_total: number;
          p_vencimento: string;
          p_parcelas?: number;
          p_intervalo_dias?: number;
          p_categoria?: string;
          p_fornecedor_id?: string;
          p_observacao?: string;
          p_pago?: boolean;
          p_forma?: string;
        };
        Returns: string[];
      };
      pagar_conta: { Args: { p_conta_id: string; p_forma: string; p_valor?: number; p_data?: string; p_do_caixa?: boolean }; Returns: undefined };
      estornar_conta: { Args: { p_conta_id: string }; Returns: undefined };
      registrar_compra: {
        Args: {
          p_loja_id: string;
          p_itens: Json;
          p_fornecedor_id?: string;
          p_numero_nota?: string;
          p_data?: string;
          p_observacao?: string;
          p_pagamento?: Json;
        };
        Returns: string;
      };
      fluxo_caixa: { Args: { p_inicio: string; p_fim: string; p_loja_id?: string }; Returns: Json };
      dre: { Args: { p_inicio: string; p_fim: string; p_loja_id?: string }; Returns: Json };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
