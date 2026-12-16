"""Menu pictures posed by hand, by National Pokédex number: (its normal one's, its shiny one's), None for the usual
picture (convert._portraits: the idle animation's first frame). Colosseum's own shiny icons have a pose and an
expression of their own, so these take a shiny's from another of its battle motions, and turn a Pokémon whose face the
usual view misses (Litwick, Musharna, Stunfisk) towards the viewer.

`face` and `body` are the poses of the two pictures: (battle motion, frame, degrees turned, degrees tilted towards the
viewer); no `body` is the face's. `crop` moves the face's frame (portrait.render); `mirror` draws the face the other way round.
Alternate forms (make_pack.make_forms) keep the usual picture.
"""


def _pose(face, body=None, crop=None, mirror=False):
    return {'face': face, 'body': body, 'crop': crop, 'mirror': mirror}


PICTURES = {
    495: (None, _pose((12, 5, 30, 0), crop=(1.05, -0.16, 0.06))),   # Snivy
    500: (None, _pose((3, 9, 0, 0))),       # Emboar
    518: (_pose((0, 0, 70, -45), crop=(0.88, 0, 0)),   # Musharna
          _pose((6, 7, 50, -50), crop=(1.02, 0.02, 0))),
    571: (None, _pose((12, 12, 0, 0), (16, 12, 0, 0))),   # Zoroark
    607: (_pose((0, 0, -70, 0), (0, 0, -60, 0), crop=(0.78, 0, 0.06)),   # Litwick
          _pose((16, 7, -60, 0), (16, 7, -55, 0), crop=(0.78, 0, 0.06), mirror=True)),
    618: (_pose((0, 0, -18, 60), (0, 0, -20, 60), crop=(0.6, 0, 0.16)),   # Stunfisk
          _pose((8, 22, -28, 20), crop=(0.6, 0, 0.16))),
    656: (None, _pose((16, 7, 0, 0))),      # Froakie
    700: (None, _pose((13, 28, 0, 0))),     # Sylveon
    702: (_pose((0, 0, 0, 0), crop=(0.78, 0.02, 0.03)),   # Dedenne
          _pose((16, 7, 0, 0), (16, 3, 0, 0), crop=(0.75, 0, 0))),
    727: (None, _pose((8, 9, 0, 0))),       # Incineroar
    745: (None, _pose((12, 22, 0, 0))),     # Lycanroc
    778: (None, _pose((17, 12, -40, 0))),   # Mimikyu
}
