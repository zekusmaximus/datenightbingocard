-- Create the boards table
CREATE TABLE public.boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_code text UNIQUE NOT NULL,
  board_title text NOT NULL DEFAULT '2026 Date Bingo',
  year int NOT NULL DEFAULT 2026,
  person_a text NOT NULL DEFAULT 'Ashley',
  person_b text NOT NULL DEFAULT 'Jeff',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Create board_members junction table
CREATE TABLE public.board_members (
  board_id uuid REFERENCES public.boards(id) ON DELETE CASCADE NOT NULL,
  user_id uuid NOT NULL,
  joined_at timestamptz DEFAULT now(),
  PRIMARY KEY (board_id, user_id)
);

-- Create squares table for the 5x5 bingo grid
CREATE TABLE public.squares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid REFERENCES public.boards(id) ON DELETE CASCADE NOT NULL,
  position int NOT NULL CHECK (position >= 0 AND position <= 24),
  title text,
  teaser text,
  description text,
  tags text[] NOT NULL DEFAULT '{}',
  status text NOT NULL CHECK (status IN ('empty', 'filled', 'completed')) DEFAULT 'empty',
  completed_at date,
  date_notes text,
  vibe_rating int CHECK (vibe_rating IS NULL OR (vibe_rating >= 1 AND vibe_rating <= 5)),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, position)
);

-- Create photos table
CREATE TABLE public.photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id uuid REFERENCES public.boards(id) ON DELETE CASCADE NOT NULL,
  square_id uuid REFERENCES public.squares(id) ON DELETE CASCADE NOT NULL,
  storage_path text NOT NULL,
  mime text NOT NULL,
  bytes bigint NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

-- Create indexes for better query performance
CREATE INDEX idx_board_members_user_id ON public.board_members(user_id);
CREATE INDEX idx_board_members_board_id ON public.board_members(board_id);
CREATE INDEX idx_squares_board_id ON public.squares(board_id);
CREATE INDEX idx_photos_square_id ON public.photos(square_id);
CREATE INDEX idx_photos_board_id ON public.photos(board_id);
CREATE INDEX idx_boards_couple_code ON public.boards(couple_code);

-- Enable RLS on all tables
ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.board_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.squares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;

-- Helper function to check if user is a board member
CREATE OR REPLACE FUNCTION public.is_board_member(board_uuid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.board_members
    WHERE board_id = board_uuid AND user_id = auth.uid()
  )
$$;

-- RLS Policies for boards
CREATE POLICY "Users can view boards they are members of"
ON public.boards FOR SELECT
USING (public.is_board_member(id));

CREATE POLICY "Users can update boards they are members of"
ON public.boards FOR UPDATE
USING (public.is_board_member(id));

CREATE POLICY "Anyone can insert boards"
ON public.boards FOR INSERT
WITH CHECK (true);

-- RLS Policies for board_members
CREATE POLICY "Users can view board members for their boards"
ON public.board_members FOR SELECT
USING (public.is_board_member(board_id));

CREATE POLICY "Users can insert themselves as board members"
ON public.board_members FOR INSERT
WITH CHECK (user_id = auth.uid());

-- RLS Policies for squares
CREATE POLICY "Users can view squares for their boards"
ON public.squares FOR SELECT
USING (public.is_board_member(board_id));

CREATE POLICY "Users can insert squares for their boards"
ON public.squares FOR INSERT
WITH CHECK (public.is_board_member(board_id));

CREATE POLICY "Users can update squares for their boards"
ON public.squares FOR UPDATE
USING (public.is_board_member(board_id));

CREATE POLICY "Users can delete squares for their boards"
ON public.squares FOR DELETE
USING (public.is_board_member(board_id));

-- RLS Policies for photos
CREATE POLICY "Users can view photos for their boards"
ON public.photos FOR SELECT
USING (public.is_board_member(board_id));

CREATE POLICY "Users can insert photos for their boards"
ON public.photos FOR INSERT
WITH CHECK (public.is_board_member(board_id));

CREATE POLICY "Users can delete photos for their boards"
ON public.photos FOR DELETE
USING (public.is_board_member(board_id));

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Trigger for squares updated_at
CREATE TRIGGER update_squares_updated_at
BEFORE UPDATE ON public.squares
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Function to generate couple code (16+ chars with hyphens for readability)
CREATE OR REPLACE FUNCTION public.generate_couple_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  chars text := 'abcdefghjkmnpqrstuvwxyz23456789';
  result text := '';
  i integer;
BEGIN
  -- Generate 4 groups of 4 characters separated by hyphens (total 16 chars + 3 hyphens)
  FOR g IN 1..4 LOOP
    FOR i IN 1..4 LOOP
      result := result || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
    END LOOP;
    IF g < 4 THEN
      result := result || '-';
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

-- Function to create a new board with 25 empty squares
CREATE OR REPLACE FUNCTION public.create_board_with_squares(
  p_person_a text DEFAULT 'Ashley',
  p_person_b text DEFAULT 'Jeff',
  p_board_title text DEFAULT '2026 Date Bingo'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_board_id uuid;
  new_couple_code text;
  code_exists boolean;
BEGIN
  -- Generate unique couple code
  LOOP
    new_couple_code := public.generate_couple_code();
    SELECT EXISTS(SELECT 1 FROM public.boards WHERE couple_code = new_couple_code) INTO code_exists;
    EXIT WHEN NOT code_exists;
  END LOOP;

  -- Create the board
  INSERT INTO public.boards (couple_code, board_title, person_a, person_b)
  VALUES (new_couple_code, p_board_title, p_person_a, p_person_b)
  RETURNING id INTO new_board_id;

  -- Add creator as board member
  INSERT INTO public.board_members (board_id, user_id)
  VALUES (new_board_id, auth.uid());

  -- Create 25 empty squares
  FOR i IN 0..24 LOOP
    INSERT INTO public.squares (board_id, position)
    VALUES (new_board_id, i);
  END LOOP;

  RETURN new_board_id;
END;
$$;

-- Function to join a board via couple code
CREATE OR REPLACE FUNCTION public.join_board_by_code(p_couple_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  found_board_id uuid;
BEGIN
  -- Find the board
  SELECT id INTO found_board_id
  FROM public.boards
  WHERE couple_code = p_couple_code;

  IF found_board_id IS NULL THEN
    RAISE EXCEPTION 'Invalid couple code';
  END IF;

  -- Add user as member if not already
  INSERT INTO public.board_members (board_id, user_id)
  VALUES (found_board_id, auth.uid())
  ON CONFLICT (board_id, user_id) DO NOTHING;

  RETURN found_board_id;
END;
$$;

-- Function to regenerate couple code
CREATE OR REPLACE FUNCTION public.regenerate_couple_code(p_board_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_couple_code text;
  code_exists boolean;
BEGIN
  -- Check if user is a member
  IF NOT public.is_board_member(p_board_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- Generate unique couple code
  LOOP
    new_couple_code := public.generate_couple_code();
    SELECT EXISTS(SELECT 1 FROM public.boards WHERE couple_code = new_couple_code) INTO code_exists;
    EXIT WHEN NOT code_exists;
  END LOOP;

  -- Update the board
  UPDATE public.boards
  SET couple_code = new_couple_code
  WHERE id = p_board_id;

  RETURN new_couple_code;
END;
$$;

-- Create storage bucket for photos
INSERT INTO storage.buckets (id, name, public)
VALUES ('date_bingo_photos', 'date_bingo_photos', false);

-- Storage RLS policies
CREATE POLICY "Board members can upload photos"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'date_bingo_photos' 
  AND public.is_board_member((storage.foldername(name))[1]::uuid)
);

CREATE POLICY "Board members can view photos"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'date_bingo_photos' 
  AND public.is_board_member((storage.foldername(name))[1]::uuid)
);

CREATE POLICY "Board members can delete photos"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'date_bingo_photos' 
  AND public.is_board_member((storage.foldername(name))[1]::uuid)
);