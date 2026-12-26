from PIL import Image,ImageDraw
S=4
im=Image.new('RGBA',(256*S,256*S));d=ImageDraw.Draw(im)
def coords(*pairs):return [(int(x*S),int(y*S)) for x,y in pairs]
d.rounded_rectangle((8*S,8*S,248*S,248*S),radius=56*S,fill='#102c4b')
# Open book, spine and light symbol.
left=coords((128,85),(106,73),(84,68),(59,69),(59,166),(84,164),(106,173),(128,188))
right=coords((128,85),(150,73),(172,68),(197,69),(197,166),(172,164),(150,173),(128,188))
for line in (left,right,coords((128,85),(128,188))):
 d.line(line,fill='#d5e5f4',width=13*S,joint='curve')
 for x,y in line: d.ellipse((x-6*S,y-6*S,x+6*S,y+6*S),fill='#d5e5f4')
d.line(coords((128,37),(128,54)),fill='#74c9ff',width=6*S)
d.line(coords((112,45),(144,45)),fill='#74c9ff',width=6*S)
im=im.resize((256,256),Image.Resampling.LANCZOS)
im.save('ui/lume.png');im.save('Lume.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
