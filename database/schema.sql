--
-- PostgreSQL database dump
--

\restrict Jj3ggjz3DuAjCQZUwdqFqN2Mknjea10FiwVGrZdFiptvdd2E2UvgyoXLFAORELy

-- Dumped from database version 17.11
-- Dumped by pg_dump version 17.11

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: citas; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.citas (
    id integer NOT NULL,
    mascota_id integer NOT NULL,
    veterinario_id integer NOT NULL,
    fecha date NOT NULL,
    hora time without time zone NOT NULL,
    motivo_consulta text,
    estado character varying(20) DEFAULT 'programada'::character varying NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT citas_estado_check CHECK (((estado)::text = ANY ((ARRAY['programada'::character varying, 'cancelada'::character varying, 'completada'::character varying])::text[])))
);


ALTER TABLE public.citas OWNER TO postgres;

--
-- Name: citas_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.citas ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.citas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: historias_clinicas; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.historias_clinicas (
    id integer NOT NULL,
    mascota_id integer NOT NULL,
    veterinario_id integer NOT NULL,
    fecha_atencion date NOT NULL,
    motivo_consulta text NOT NULL,
    peso_actual_kg numeric(5,2),
    diagnostico text NOT NULL,
    tratamiento text,
    observaciones text,
    creado_en timestamp without time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.historias_clinicas OWNER TO postgres;

--
-- Name: historias_clinicas_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.historias_clinicas ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.historias_clinicas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: horarios_veterinario; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.horarios_veterinario (
    id integer NOT NULL,
    veterinario_id integer NOT NULL,
    dia_semana smallint NOT NULL,
    hora_inicio time without time zone NOT NULL,
    hora_fin time without time zone NOT NULL,
    CONSTRAINT horarios_veterinario_check CHECK ((hora_fin > hora_inicio)),
    CONSTRAINT horarios_veterinario_dia_semana_check CHECK (((dia_semana >= 1) AND (dia_semana <= 7)))
);


ALTER TABLE public.horarios_veterinario OWNER TO postgres;

--
-- Name: horarios_veterinario_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.horarios_veterinario ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.horarios_veterinario_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: mascotas; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.mascotas (
    id integer NOT NULL,
    propietario_id integer NOT NULL,
    nombre character varying(100) NOT NULL,
    especie character varying(10) NOT NULL,
    raza character varying(100),
    sexo character varying(10),
    fecha_nacimiento date,
    edad_aproximada character varying(50),
    peso_kg numeric(5,2),
    color_senas character varying(200),
    discapacidad character varying(200),
    alergia_medicamento character varying(200),
    creado_en timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT mascotas_especie_check CHECK (((especie)::text = ANY ((ARRAY['perro'::character varying, 'gato'::character varying])::text[]))),
    CONSTRAINT mascotas_sexo_check CHECK (((sexo)::text = ANY ((ARRAY['macho'::character varying, 'hembra'::character varying])::text[])))
);


ALTER TABLE public.mascotas OWNER TO postgres;

--
-- Name: mascotas_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.mascotas ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.mascotas_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: medicamentos; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.medicamentos (
    id integer NOT NULL,
    nombre character varying(150) NOT NULL,
    tipo character varying(50) NOT NULL,
    cantidad_disponible integer NOT NULL,
    unidad_medida character varying(20),
    fecha_vencimiento date,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT medicamentos_cantidad_disponible_check CHECK ((cantidad_disponible >= 0))
);


ALTER TABLE public.medicamentos OWNER TO postgres;

--
-- Name: medicamentos_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.medicamentos ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.medicamentos_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: medicamentos_recetados; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.medicamentos_recetados (
    id integer NOT NULL,
    historia_clinica_id integer NOT NULL,
    nombre_medicamento character varying(150) NOT NULL,
    dosis character varying(100) NOT NULL,
    duracion character varying(100) NOT NULL
);


ALTER TABLE public.medicamentos_recetados OWNER TO postgres;

--
-- Name: medicamentos_recetados_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.medicamentos_recetados ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.medicamentos_recetados_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: propietarios; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.propietarios (
    id integer NOT NULL,
    nombre_completo character varying(150) NOT NULL,
    documento character varying(20) NOT NULL,
    telefono character varying(20) NOT NULL,
    direccion character varying(200),
    correo character varying(150),
    creado_en timestamp without time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.propietarios OWNER TO postgres;

--
-- Name: propietarios_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.propietarios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.propietarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: recordatorios; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.recordatorios (
    id integer NOT NULL,
    mascota_id integer NOT NULL,
    tipo character varying(10) NOT NULL,
    nombre character varying(150) NOT NULL,
    fecha date NOT NULL,
    estado character varying(10) DEFAULT 'pendiente'::character varying NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT recordatorios_estado_check CHECK (((estado)::text = ANY ((ARRAY['pendiente'::character varying, 'cumplido'::character varying, 'cancelado'::character varying])::text[]))),
    CONSTRAINT recordatorios_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['vacuna'::character varying, 'control'::character varying])::text[])))
);


ALTER TABLE public.recordatorios OWNER TO postgres;

--
-- Name: recordatorios_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.recordatorios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.recordatorios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: usuarios; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.usuarios (
    id integer NOT NULL,
    correo character varying(150) NOT NULL,
    password_hash character varying(255) NOT NULL,
    rol character varying(20) NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT usuarios_rol_check CHECK (((rol)::text = ANY ((ARRAY['administrador'::character varying, 'veterinario'::character varying])::text[])))
);


ALTER TABLE public.usuarios OWNER TO postgres;

--
-- Name: usuarios_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.usuarios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.usuarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: veterinarios; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.veterinarios (
    id integer NOT NULL,
    nombre_completo character varying(150) NOT NULL,
    documento character varying(20) NOT NULL,
    tarjeta_profesional character varying(30) NOT NULL,
    especialidad character varying(100) NOT NULL,
    correo character varying(150),
    telefono character varying(20),
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.veterinarios OWNER TO postgres;

--
-- Name: veterinarios_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

ALTER TABLE public.veterinarios ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.veterinarios_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: vista_medicamentos; Type: VIEW; Schema: public; Owner: postgres
--

CREATE VIEW public.vista_medicamentos AS
 SELECT id,
    nombre,
    tipo,
    cantidad_disponible,
    unidad_medida,
    fecha_vencimiento,
    activo,
    creado_en,
        CASE
            WHEN (activo = false) THEN 'inactivo'::text
            WHEN (cantidad_disponible = 0) THEN 'agotado'::text
            ELSE 'disponible'::text
        END AS estado
   FROM public.medicamentos m;


ALTER VIEW public.vista_medicamentos OWNER TO postgres;

--
-- Name: citas citas_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.citas
    ADD CONSTRAINT citas_pkey PRIMARY KEY (id);


--
-- Name: historias_clinicas historias_clinicas_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.historias_clinicas
    ADD CONSTRAINT historias_clinicas_pkey PRIMARY KEY (id);


--
-- Name: horarios_veterinario horarios_veterinario_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.horarios_veterinario
    ADD CONSTRAINT horarios_veterinario_pkey PRIMARY KEY (id);


--
-- Name: mascotas mascotas_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mascotas
    ADD CONSTRAINT mascotas_pkey PRIMARY KEY (id);


--
-- Name: medicamentos medicamentos_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicamentos
    ADD CONSTRAINT medicamentos_pkey PRIMARY KEY (id);


--
-- Name: medicamentos_recetados medicamentos_recetados_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicamentos_recetados
    ADD CONSTRAINT medicamentos_recetados_pkey PRIMARY KEY (id);


--
-- Name: propietarios propietarios_documento_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.propietarios
    ADD CONSTRAINT propietarios_documento_key UNIQUE (documento);


--
-- Name: propietarios propietarios_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.propietarios
    ADD CONSTRAINT propietarios_pkey PRIMARY KEY (id);


--
-- Name: recordatorios recordatorios_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.recordatorios
    ADD CONSTRAINT recordatorios_pkey PRIMARY KEY (id);


--
-- Name: usuarios usuarios_correo_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_correo_key UNIQUE (correo);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: veterinarios veterinarios_documento_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.veterinarios
    ADD CONSTRAINT veterinarios_documento_key UNIQUE (documento);


--
-- Name: veterinarios veterinarios_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.veterinarios
    ADD CONSTRAINT veterinarios_pkey PRIMARY KEY (id);


--
-- Name: veterinarios veterinarios_tarjeta_profesional_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.veterinarios
    ADD CONSTRAINT veterinarios_tarjeta_profesional_key UNIQUE (tarjeta_profesional);


--
-- Name: idx_citas_sin_cruce; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_citas_sin_cruce ON public.citas USING btree (veterinario_id, fecha, hora) WHERE ((estado)::text = 'programada'::text);


--
-- Name: idx_citas_veterinario; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_citas_veterinario ON public.citas USING btree (veterinario_id, fecha);


--
-- Name: idx_historias_mascota; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_historias_mascota ON public.historias_clinicas USING btree (mascota_id);


--
-- Name: idx_mascotas_propietario; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_mascotas_propietario ON public.mascotas USING btree (propietario_id);


--
-- Name: idx_recordatorios_fecha; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_recordatorios_fecha ON public.recordatorios USING btree (fecha) WHERE ((estado)::text = 'pendiente'::text);


--
-- Name: citas citas_mascota_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.citas
    ADD CONSTRAINT citas_mascota_id_fkey FOREIGN KEY (mascota_id) REFERENCES public.mascotas(id);


--
-- Name: citas citas_veterinario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.citas
    ADD CONSTRAINT citas_veterinario_id_fkey FOREIGN KEY (veterinario_id) REFERENCES public.veterinarios(id);


--
-- Name: historias_clinicas historias_clinicas_mascota_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.historias_clinicas
    ADD CONSTRAINT historias_clinicas_mascota_id_fkey FOREIGN KEY (mascota_id) REFERENCES public.mascotas(id);


--
-- Name: historias_clinicas historias_clinicas_veterinario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.historias_clinicas
    ADD CONSTRAINT historias_clinicas_veterinario_id_fkey FOREIGN KEY (veterinario_id) REFERENCES public.veterinarios(id);


--
-- Name: horarios_veterinario horarios_veterinario_veterinario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.horarios_veterinario
    ADD CONSTRAINT horarios_veterinario_veterinario_id_fkey FOREIGN KEY (veterinario_id) REFERENCES public.veterinarios(id) ON DELETE CASCADE;


--
-- Name: mascotas mascotas_propietario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.mascotas
    ADD CONSTRAINT mascotas_propietario_id_fkey FOREIGN KEY (propietario_id) REFERENCES public.propietarios(id);


--
-- Name: medicamentos_recetados medicamentos_recetados_historia_clinica_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.medicamentos_recetados
    ADD CONSTRAINT medicamentos_recetados_historia_clinica_id_fkey FOREIGN KEY (historia_clinica_id) REFERENCES public.historias_clinicas(id) ON DELETE CASCADE;


--
-- Name: recordatorios recordatorios_mascota_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.recordatorios
    ADD CONSTRAINT recordatorios_mascota_id_fkey FOREIGN KEY (mascota_id) REFERENCES public.mascotas(id);


--
-- PostgreSQL database dump complete
--

\unrestrict Jj3ggjz3DuAjCQZUwdqFqN2Mknjea10FiwVGrZdFiptvdd2E2UvgyoXLFAORELy

