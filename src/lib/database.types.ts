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
          observacao: string | null;
          user_id: string;
          valor_abertura: number;
          valor_contado: number | null;
          valor_esperado: number | null;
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
        };
        Insert: {
          ativo?: boolean;
          id?: string;
          limite_fiado?: number | null;
          nome: string;
          observacao?: string | null;
          telefone?: string | null;
        };
        Update: {
          ativo?: boolean;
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
          observacao: string | null;
          tipo: string;
          user_id: string;
          valor: number;
          venda_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      produtos: {
        Row: {
          ativo: boolean;
          categoria: string | null;
          codigo_barras: string | null;
          criado_em: string;
          estoque: number;
          estoque_minimo: number;
          id: string;
          nome: string;
          preco_custo: number;
          preco_venda: number;
          unidade: string;
          user_id: string;
        };
        Insert: {
          ativo?: boolean;
          categoria?: string | null;
          codigo_barras?: string | null;
          estoque?: number;
          id?: string;
          nome: string;
          preco_custo?: number;
          preco_venda: number;
          unidade?: string;
        };
        Update: {
          ativo?: boolean;
          categoria?: string | null;
          codigo_barras?: string | null;
          estoque?: number;
          nome?: string;
          preco_custo?: number;
          preco_venda?: number;
          unidade?: string;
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
          quantidade: number;
          total: number;
          user_id: string;
          venda_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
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
          subtotal: number;
          total: number;
          troco: number;
          user_id: string;
          valor_recebido: number | null;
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
        ];
      };
    };
    Views: {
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
        };
        Relationships: [];
      };
    };
    Functions: {
      abrir_caixa: { Args: { p_valor_abertura: number }; Returns: string };
      cancelar_venda: { Args: { p_venda_id: string }; Returns: undefined };
      fechar_caixa: { Args: { p_observacao?: string; p_valor_contado: number }; Returns: Json };
      finalizar_venda: {
        Args: { p_cliente_id?: string; p_desconto?: number; p_forma_pagamento: string; p_itens: Json; p_valor_recebido?: number };
        Returns: string;
      };
      movimentar_caixa: { Args: { p_motivo?: string; p_tipo: string; p_valor: number }; Returns: string };
      painel: { Args: { p_fim: string; p_inicio: string }; Returns: Json };
      receber_fiado: {
        Args: { p_cliente_id: string; p_forma_pagamento: string; p_observacao?: string; p_valor: number };
        Returns: string;
      };
      resumo_caixa: { Args: Record<PropertyKey, never>; Returns: Json };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
