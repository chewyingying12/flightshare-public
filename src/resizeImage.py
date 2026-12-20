from PIL import Image

# Open your original image
img = Image.open("src/assets/planeIconLarge.png")

# Option 1: Keep aspect ratio (width=128px, height proportionate ~85px)
img.resize((128, 85), Image.Resampling.LANCZOS).save("src/assets/planeIcon.png")
